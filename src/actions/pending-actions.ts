'use server';

import { z } from 'zod';
import { getSessionActionRole } from '@/lib/action-catalog/get-session-action-role';
import { getSession } from '@/lib/auth';
import { PROJECT_LOCALE } from '@/lib/i18n/project-locale';
import { getRequestLocale } from '@/lib/i18n/server';
import { prisma } from '@/lib/prisma';
import { reportError } from '@/lib/report-error';
import { readGatewayConfig } from '../gateway/config';
import { extractSensitiveOutput, getAgentToolCatalog } from '../chat/action-tools';
import type { SensitiveOutputItem } from '../chat/action-tools';
import { agentMessages } from '../messages';
import { actionFailure, actionSuccess, requireActiveUser } from './shared';
import type { ActionResult } from './shared';
import { sendConfirmationTelemetry } from '../chat/turn-telemetry';

// Maximum allowed character length for a pending action identifier.
const MAX_PENDING_ACTION_ID_LENGTH = 200;

// Allowed lifecycle statuses for a persisted AgentPendingAction row.
export type PendingActionStatus = 'pending' | 'confirmed' | 'cancelled' | 'failed';

// Safe summary of one pending action card associated with a conversation.
export interface PendingActionSummary {
  id: string;
  toolCallId: string;
  actionName: string;
  input: Record<string, unknown>;
  status: PendingActionStatus;
  expiresAt: string;
}

// Safe payload returned after confirming or cancelling a pending action.
export interface ResolvedPendingActionData {
  pendingActionId: string;
  actionName: string;
  status: 'confirmed' | 'cancelled';
  sensitiveOutputs: SensitiveOutputItem[];
}

// Zod schema validating user decisions on a pending confirmation card.
const resolvePendingActionInputSchema = z
  .object({
    pendingActionId: z.string().trim().min(1).max(MAX_PENDING_ACTION_ID_LENGTH),
    decision: z.enum(['confirm', 'cancel']),
  })
  .strict();

/**
 * Checks whether an unknown value is a non-null plain object (excluding arrays).
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Detects whether a sanitized action result reports a structured application failure.
 */
function isFailedActionResult(result: unknown): boolean {
  if (!isPlainObject(result)) {
    return false;
  }
  return result.success === false || result.response === 'error';
}

/**
 * Atomically confirms or cancels a pending action owned by the active signed-in user,
 * re-verifying the user's current catalog role before executing and isolating any
 * sensitive outputs so they are returned only to the browser and never stored.
 */
export async function resolvePendingActionAction(
  input: unknown,
): Promise<ActionResult<ResolvedPendingActionData>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const session = await getSession();
    const role = await getSessionActionRole(session);
    if (!role) {
      return actionFailure(messages.errors.session);
    }

    const parsed = resolvePendingActionInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const now = new Date();
    const nextStatus = parsed.data.decision === 'confirm' ? 'confirmed' : 'cancelled';

    const claimedPending = await prisma.$transaction(async (tx) => {
      const pending = await tx.agentPendingAction.findFirst({
        where: {
          id: parsed.data.pendingActionId,
          userId: authCheck.userId,
          status: 'pending',
        },
        select: {
          id: true,
          conversationId: true,
          actionName: true,
          inputJson: true,
          toolCallId: true,
          telemetryTurnId: true,
          expiresAt: true,
        },
      });
      if (!pending) {
        return null;
      }

      const expired = pending.expiresAt <= now;
      const claimed = await tx.agentPendingAction.updateMany({
        where: {
          id: pending.id,
          userId: authCheck.userId,
          status: 'pending',
        },
        data: {
          status: expired ? 'expired' : nextStatus,
          resolvedAt: now,
        },
      });
      if (claimed.count !== 1) {
        return null;
      }

      return { ...pending, expired };
    });

    if (!claimedPending) {
      return actionFailure(messages.errors.pendingActionExpired);
    }

    const reportConfirmation = (outcome: 'confirmed' | 'cancelled' | 'failed' | 'expired') => {
      if (!claimedPending.telemetryTurnId) {
        return;
      }
      sendConfirmationTelemetry(readGatewayConfig(), {
        userId: authCheck.userId,
        sessionId: claimedPending.conversationId,
        turnId: claimedPending.telemetryTurnId,
        toolCallId: claimedPending.toolCallId,
        actionName: claimedPending.actionName,
        outcome,
        decidedAt: now,
      });
    };

    if (claimedPending.expired) {
      reportConfirmation('expired');
      return actionFailure(messages.errors.pendingActionExpired);
    }

    if (parsed.data.decision === 'cancel') {
      reportConfirmation('cancelled');
      await prisma.agentMessage.create({
        data: {
          conversationId: claimedPending.conversationId,
          role: 'assistant',
          content: messages.success.actionCancelled,
        },
        select: { id: true },
      });
      await prisma.agentConversation.update({
        where: { id: claimedPending.conversationId },
        data: { updatedAt: new Date() },
      });

      return actionSuccess(messages.success.actionCancelled, {
        pendingActionId: claimedPending.id,
        actionName: claimedPending.actionName,
        status: 'cancelled',
        sensitiveOutputs: [],
      });
    }

    const descriptor = [...getAgentToolCatalog(role).byName.values()].find(
      (action) => action.name === claimedPending.actionName,
    );
    let parsedInputJson: unknown;
    let jsonValid = true;
    try {
      parsedInputJson = JSON.parse(claimedPending.inputJson);
    } catch {
      jsonValid = false;
    }

    const validated = descriptor && jsonValid ? descriptor.schema.safeParse(parsedInputJson) : null;
    if (!descriptor || !validated?.success) {
      reportConfirmation('failed');
      await prisma.agentPendingAction.update({
        where: { id: claimedPending.id },
        data: { status: 'failed' },
      });
      return actionFailure(messages.errors.actionForbidden);
    }

    let rawResult: unknown;
    try {
      rawResult = await descriptor.run(validated.data);
    } catch {
      reportConfirmation('failed');
      await prisma.agentPendingAction.update({
        where: { id: claimedPending.id },
        data: { status: 'failed' },
      });
      await prisma.agentMessage.create({
        data: {
          conversationId: claimedPending.conversationId,
          role: 'assistant',
          content: messages.errors.actionFailed,
        },
        select: { id: true },
      });
      return actionFailure(messages.errors.actionFailed);
    }

    const { sanitized, sensitiveOutputs } = extractSensitiveOutput(
      rawResult,
      descriptor.sensitive.output,
    );
    if (isFailedActionResult(sanitized)) {
      reportConfirmation('failed');
      await prisma.agentPendingAction.update({
        where: { id: claimedPending.id },
        data: { status: 'failed' },
      });
      await prisma.agentMessage.create({
        data: {
          conversationId: claimedPending.conversationId,
          role: 'assistant',
          content: messages.errors.actionFailed,
        },
        select: { id: true },
      });
      return actionFailure(messages.errors.actionFailed);
    }

    reportConfirmation('confirmed');
    await prisma.agentMessage.create({
      data: {
        conversationId: claimedPending.conversationId,
        role: 'assistant',
        content: messages.success.actionConfirmed,
      },
      select: { id: true },
    });
    await prisma.agentConversation.update({
      where: { id: claimedPending.conversationId },
      data: { updatedAt: new Date() },
    });

    return actionSuccess(messages.success.actionConfirmed, {
      pendingActionId: claimedPending.id,
      actionName: claimedPending.actionName,
      status: 'confirmed',
      sensitiveOutputs,
    });
  } catch (error) {
    reportError(error, { area: 'agent.pendingActions.resolve' });
    return actionFailure(messages.errors.unexpected);
  }
}
