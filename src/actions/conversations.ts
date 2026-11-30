'use server';

import { z } from 'zod';
import { PROJECT_LOCALE } from '@/lib/i18n/project-locale';
import { getRequestLocale } from '@/lib/i18n/server';
import { prisma } from '@/lib/prisma';
import { reportError } from '@/lib/report-error';
import type { ToolTraceEntry } from '../chat/read-only-tools';
import { agentMessages } from '../messages';
import type { PendingActionSummary } from './pending-actions';
import { actionFailure, actionSuccess, requireActiveUser } from './shared';
import type { ActionResult } from './shared';

// Maximum number of recent conversations returned for the sidebar list.
const MAX_CONVERSATIONS_LIST = 50;

// Maximum number of messages returned for a single conversation.
const MAX_CONVERSATION_MESSAGES = 200;

// Maximum number of active pending confirmation cards returned for a conversation.
const MAX_PENDING_ACTIONS = 20;

// Maximum allowed character length for a conversation identifier.
const MAX_CONVERSATION_ID_LENGTH = 200;

// Allowed dashboard view preference values stored on User.dashboardView.
const DASHBOARD_VIEWS = ['dashboard', 'agent'] as const;

// Supported dashboard view preference value.
export type DashboardViewMode = (typeof DASHBOARD_VIEWS)[number];

// Safe payload returned after updating the user's dashboard view preference.
export interface DashboardViewData {
  view: DashboardViewMode;
}

// Safe summary of one conversation owned by the current user.
export interface ConversationSummary {
  id: string;
  title: string;
  provider: string;
  model: string;
  updatedAt: string;
}

// Safe message item loaded from an owned conversation.
export interface ConversationMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTrace: ToolTraceEntry[];
  createdAt: string;
  telemetryTurnId?: string | null;
}

// Full conversation payload including its bounded ordered messages and pending actions.
export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessageItem[];
  pendingActions: PendingActionSummary[];
}

// Safe payload returned after deleting an owned conversation.
export interface DeletedConversationData {
  conversationId: string;
}

// Zod schema for validating dashboard view preference updates.
const setDashboardViewInputSchema = z
  .object({
    view: z.enum(DASHBOARD_VIEWS),
  })
  .strict();

// Zod schema for validating actions targeting one conversation by ID.
const conversationIdInputSchema = z
  .object({
    conversationId: z.string().trim().min(1).max(MAX_CONVERSATION_ID_LENGTH),
  })
  .strict();

// Zod schema for validating persisted tool trace metadata on assistant messages.
const storedToolTraceSchema = z.array(
  z.object({
    toolCallId: z.string().min(1),
    toolName: z.string().min(1),
    actionName: z.string().min(1).optional(),
    ok: z.boolean(),
    pendingConfirmation: z.boolean().optional(),
  }),
);

/**
 * Safely parses serialized tool trace JSON on an AgentMessage row, returning an
 * empty list when absent or malformed.
 */
function parseToolTrace(toolTraceJson: string | null): ToolTraceEntry[] {
  if (!toolTraceJson) {
    return [];
  }

  let raw: unknown;
  try {
    raw = JSON.parse(toolTraceJson);
  } catch {
    return [];
  }

  const parsed = storedToolTraceSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

/**
 * Safely parses serialized JSON input on an AgentPendingAction row into a plain record.
 */
function parsePendingActionInput(inputJson: string): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(inputJson);
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      return raw as Record<string, unknown>;
    }
  } catch {
    // Fall back to an empty object when stored JSON is malformed.
  }
  return {};
}

/**
 * Updates the signed-in active user's preferred dashboard view (`dashboard` or `agent`).
 */
export async function setDashboardViewAction(
  input: unknown,
): Promise<ActionResult<DashboardViewData>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = setDashboardViewInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    if (parsed.data.view === 'agent') {
      const providerCount = await prisma.agentProviderKey.count({
        where: { userId: authCheck.userId },
      });
      if (providerCount === 0) {
        return actionFailure(messages.errors.providerRequired);
      }
    }

    await prisma.user.update({
      where: { id: authCheck.userId },
      data: { dashboardView: parsed.data.view },
    });

    return actionSuccess(messages.success.viewUpdated, {
      view: parsed.data.view,
    });
  } catch (error) {
    reportError(error, { area: 'agent.view.set' });
    return actionFailure(messages.errors.unexpected);
  }
}

/**
 * Lists up to 50 recent conversations owned by the authenticated active user,
 * ordered by most recently updated first.
 */
export async function listConversationsAction(): Promise<ActionResult<ConversationSummary[]>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const rows = await prisma.agentConversation.findMany({
      where: { userId: authCheck.userId },
      select: {
        id: true,
        title: true,
        provider: true,
        model: true,
        updatedAt: true,
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: MAX_CONVERSATIONS_LIST,
    });

    return actionSuccess(
      messages.success.conversationsLoaded,
      rows.map((row) => ({
        id: row.id,
        title: row.title,
        provider: row.provider,
        model: row.model,
        updatedAt: row.updatedAt.toISOString(),
      })),
    );
  } catch (error) {
    reportError(error, { area: 'agent.conversations.list' });
    return actionFailure(messages.errors.unexpected);
  }
}

/**
 * Loads one conversation owned by the authenticated active user along with up to
 * 200 ordered messages.
 */
export async function getConversationAction(
  input: unknown,
): Promise<ActionResult<ConversationDetail>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = conversationIdInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const conversation = await prisma.agentConversation.findFirst({
      where: {
        id: parsed.data.conversationId,
        userId: authCheck.userId,
      },
      select: {
        id: true,
        title: true,
        provider: true,
        model: true,
        updatedAt: true,
      },
    });
    if (!conversation) {
      return actionFailure(messages.errors.conversationNotFound);
    }

    const [messageRows, pendingActionRows] = await Promise.all([
      prisma.agentMessage.findMany({
        where: { conversationId: conversation.id },
        select: {
          id: true,
          role: true,
          content: true,
          toolTraceJson: true,
          telemetryTurnId: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: MAX_CONVERSATION_MESSAGES,
      }),
      prisma.agentPendingAction.findMany({
        where: {
          conversationId: conversation.id,
          userId: authCheck.userId,
          status: 'pending',
          expiresAt: { gt: new Date() },
        },
        select: {
          id: true,
          toolCallId: true,
          actionName: true,
          inputJson: true,
          expiresAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: MAX_PENDING_ACTIONS,
      }),
    ]);

    return actionSuccess(messages.success.conversationLoaded, {
      id: conversation.id,
      title: conversation.title,
      provider: conversation.provider,
      model: conversation.model,
      updatedAt: conversation.updatedAt.toISOString(),
      messages: messageRows.map((row) => ({
        id: row.id,
        role: row.role === 'assistant' ? 'assistant' : 'user',
        content: row.content,
        toolTrace: parseToolTrace(row.toolTraceJson),
        createdAt: row.createdAt.toISOString(),
        telemetryTurnId: row.telemetryTurnId,
      })),
      pendingActions: pendingActionRows.map((row) => ({
        id: row.id,
        toolCallId: row.toolCallId,
        actionName: row.actionName,
        input: parsePendingActionInput(row.inputJson),
        status: 'pending' as const,
        expiresAt: row.expiresAt.toISOString(),
      })),
    });
  } catch (error) {
    reportError(error, { area: 'agent.conversations.get' });
    return actionFailure(messages.errors.unexpected);
  }
}

/**
 * Deletes a conversation owned by the authenticated active user.
 */
export async function deleteConversationAction(
  input: unknown,
): Promise<ActionResult<DeletedConversationData>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = conversationIdInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const deleted = await prisma.agentConversation.deleteMany({
      where: {
        id: parsed.data.conversationId,
        userId: authCheck.userId,
      },
    });
    if (deleted.count !== 1) {
      return actionFailure(messages.errors.conversationNotFound);
    }

    return actionSuccess(messages.success.conversationDeleted, {
      conversationId: parsed.data.conversationId,
    });
  } catch (error) {
    reportError(error, { area: 'agent.conversations.delete' });
    return actionFailure(messages.errors.unexpected);
  }
}
