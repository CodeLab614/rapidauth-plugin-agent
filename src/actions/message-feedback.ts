'use server';

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { PROJECT_LOCALE } from '@/lib/i18n/project-locale';
import { getRequestLocale } from '@/lib/i18n/server';
import { prisma } from '@/lib/prisma';
import { reportError } from '@/lib/report-error';
import { readGatewayConfig } from '../gateway/config';
import { sendTelemetryScore } from '../gateway/telemetry';
import { agentMessages } from '../messages';
import { actionFailure, actionSuccess, requireActiveUser } from './shared';
import type { ActionResult } from './shared';

// Maximum message identifier length accepted by the feedback action.
const MAX_MESSAGE_ID_LENGTH = 200;

// Validates the target message and the user's rating before any database lookup.
const rateAssistantMessageInputSchema = z
  .object({
    messageId: z.string().trim().min(1).max(MAX_MESSAGE_ID_LENGTH),
    value: z.union([z.literal(1), z.literal(-1)]),
    comment: z.string().optional(),
  })
  .strict();

// Safe result returned after the feedback score is accepted by the gateway.
export interface RatedAssistantMessageData {
  success: true;
}

/** Hashes the internal user identifier before it reaches the gateway. */
function hashUserId(userId: string): string {
  return createHash('sha256').update(userId).digest('hex');
}

/**
 * Rates an assistant message owned by the active user, sending only the turn,
 * user hash, rating, and optional bounded comment to the configured gateway.
 */
export async function rateAssistantMessageAction(
  input: unknown,
): Promise<ActionResult<RatedAssistantMessageData>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = rateAssistantMessageInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const message = await prisma.agentMessage.findFirst({
      where: {
        id: parsed.data.messageId,
        role: 'assistant',
        conversation: { userId: authCheck.userId },
      },
      select: { id: true, conversationId: true, telemetryTurnId: true },
    });
    if (!message?.telemetryTurnId) {
      return actionFailure(messages.errors.conversationNotFound);
    }

    const gateway = readGatewayConfig();
    if (!gateway.configured) {
      return actionFailure(messages.errors.telemetryUnavailable);
    }

    const comment = parsed.data.comment?.trim().slice(0, 500);
    const accepted = await sendTelemetryScore(gateway, {
      turnId: message.telemetryTurnId,
      sessionId: message.conversationId,
      userId: hashUserId(authCheck.userId),
      name: 'user-feedback',
      value: parsed.data.value,
      ...(comment ? { comment } : {}),
    });
    if (!accepted) {
      return actionFailure(messages.errors.telemetryUnavailable);
    }

    return actionSuccess(messages.success.feedbackSent, { success: true });
  } catch (error) {
    reportError(error, { area: 'agent.message-feedback.rate' });
    return actionFailure(messages.errors.unexpected);
  }
}
