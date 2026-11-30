import { z } from 'zod';
import { getSessionActionRole } from '@/lib/action-catalog/get-session-action-role';
import { getSession } from '@/lib/auth';
import { getRequestLocale } from '@/lib/i18n/server';
import { prisma } from '@/lib/prisma';
import { reportError } from '@/lib/report-error';
import {
  getAgentToolCatalog,
  PENDING_ACTION_TTL_MS,
  prepareOrExecuteToolCall,
} from '../chat/action-tools';
import { withActionName } from '../chat/with-action-name';
import { MAX_TOOL_ROUNDS } from '../chat/read-only-tools';
import type { ToolTraceEntry } from '../chat/read-only-tools';
import { openSecureCard } from '../chat/open-secure-card';
import { resolveReplyLocale } from '../chat/resolve-reply-locale';
import { readHasPassword } from '../chat/read-has-password';
import { getSecureCardKind, getSecureCardToolDefinitions } from '../chat/secure-cards';
import { buildAgentSystemPrompt } from '../chat/system-prompt';
import { streamChatWithGateway } from '../gateway/chat-stream';
import type { ChatMessage, ChatToolCall } from '../gateway/chat-stream';
import { readGatewayConfig } from '../gateway/config';
import { agentProviderSchema, reasoningEffortSchema } from '../gateway/contract';
import type { AgentProvider } from '../gateway/contract';

// Maximum allowed character length for a trimmed user chat message.
const MAX_USER_MESSAGE_LENGTH = 8000;

// Maximum character length for conversation titles derived from the first user message.
const MAX_CONVERSATION_TITLE_LENGTH = 80;

// Maximum character length for conversation IDs and model identifiers.
const MAX_IDENTIFIER_LENGTH = 200;

// Maximum number of prior messages loaded into model context per turn.
const MAX_HISTORY_MESSAGES = 40;

// HTTP cache headers enforced on every chat endpoint response.
const NO_STORE_HEADER = 'private, no-store';

// Zod schema validating POST /api/extensions/agent/chat request bodies.
const chatRequestBodySchema = z
  .object({
    conversationId: z.string().trim().min(1).max(MAX_IDENTIFIER_LENGTH).optional(),
    provider: agentProviderSchema.optional(),
    model: z.string().trim().min(1).max(MAX_IDENTIFIER_LENGTH).optional(),
    reasoningEffort: reasoningEffortSchema.optional(),
    message: z.string().trim().min(1).max(MAX_USER_MESSAGE_LENGTH),
  })
  .strict();

// Resolved user provider key ready to forward to the gateway.
interface ResolvedProviderKey {
  provider: AgentProvider;
  encryptedKey: string;
  defaultModel: string;
}

// Active conversation metadata used during streaming and persistence.
interface ActiveConversation {
  id: string;
  title: string;
  provider: string;
  model: string;
}

/**
 * Formats one Server-Sent Event frame with an event name and JSON-encoded payload.
 */
export function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Builds a JSON error response with private no-store cache headers.
 */
function jsonError(status: number, code: string, error: string): Response {
  return Response.json(
    { code, error },
    {
      status,
      headers: { 'Cache-Control': NO_STORE_HEADER },
    },
  );
}

/**
 * Resolves the user's saved encrypted provider key, honoring an explicit provider
 * request, otherwise preferring the existing conversation's provider or falling
 * back to the user's most recently updated key.
 */
async function resolveProviderKey(
  userId: string,
  requestedProvider?: AgentProvider,
  conversationProvider?: string,
): Promise<ResolvedProviderKey | null> {
  if (requestedProvider) {
    const row = await prisma.agentProviderKey.findUnique({
      where: {
        userId_provider: {
          userId,
          provider: requestedProvider,
        },
      },
      select: {
        provider: true,
        encryptedKey: true,
        defaultModel: true,
      },
    });
    if (!row) {
      return null;
    }

    return {
      provider: requestedProvider,
      encryptedKey: row.encryptedKey,
      defaultModel: row.defaultModel,
    };
  }

  if (conversationProvider) {
    const parsedExisting = agentProviderSchema.safeParse(conversationProvider);
    if (parsedExisting.success) {
      const existingRow = await prisma.agentProviderKey.findUnique({
        where: {
          userId_provider: {
            userId,
            provider: parsedExisting.data,
          },
        },
        select: {
          provider: true,
          encryptedKey: true,
          defaultModel: true,
        },
      });
      if (existingRow) {
        return {
          provider: parsedExisting.data,
          encryptedKey: existingRow.encryptedKey,
          defaultModel: existingRow.defaultModel,
        };
      }
    }
  }

  const latestRow = await prisma.agentProviderKey.findFirst({
    where: { userId },
    select: {
      provider: true,
      encryptedKey: true,
      defaultModel: true,
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  });
  if (!latestRow) {
    return null;
  }

  const parsedLatest = agentProviderSchema.safeParse(latestRow.provider);
  if (!parsedLatest.success) {
    return null;
  }

  return {
    provider: parsedLatest.data,
    encryptedKey: latestRow.encryptedKey,
    defaultModel: latestRow.defaultModel,
  };
}

/**
 * Loads up to 40 most recent persisted messages for a conversation in chronological
 * order and maps them to gateway ChatMessage entries.
 */
async function loadRecentHistory(conversationId: string): Promise<ChatMessage[]> {
  const rows = await prisma.agentMessage.findMany({
    where: { conversationId },
    select: { role: true, content: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: MAX_HISTORY_MESSAGES,
  });

  const history: ChatMessage[] = [];
  for (const row of rows.reverse()) {
    if (row.content.length > 0) {
      history.push({
        role: row.role === 'assistant' ? 'assistant' : 'user',
        content: row.content,
      });
    }
  }
  return history;
}

/**
 * Handles POST /api/extensions/agent/chat by verifying session, account status,
 * catalog role, gateway config, provider key, and conversation ownership, then
 * streaming read-only assistant turns as Server-Sent Events.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return jsonError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { status: true, name: true, locale: true, twoFactorEnabled: true },
    });
    if (user?.status !== 'active') {
      return jsonError(403, 'FORBIDDEN', 'Account must be active');
    }

    const role = await getSessionActionRole(session);
    if (!role) {
      return jsonError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return jsonError(400, 'INVALID_REQUEST', 'Request body must be valid JSON');
    }

    const parsedBody = chatRequestBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return jsonError(400, 'INVALID_REQUEST', 'Invalid chat request body');
    }

    const gatewayConfig = readGatewayConfig();
    if (!gatewayConfig.configured) {
      return jsonError(503, 'GATEWAY_NOT_CONFIGURED', 'Agent gateway is not configured');
    }

    let existingConversation: ActiveConversation | null = null;
    if (parsedBody.data.conversationId) {
      existingConversation = await prisma.agentConversation.findFirst({
        where: {
          id: parsedBody.data.conversationId,
          userId: session.user.id,
        },
        select: {
          id: true,
          title: true,
          provider: true,
          model: true,
        },
      });
      if (!existingConversation) {
        return jsonError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
      }
    }

    const providerKey = await resolveProviderKey(
      session.user.id,
      parsedBody.data.provider,
      existingConversation?.provider,
    );
    if (!providerKey) {
      return jsonError(422, 'NO_PROVIDER_KEY', 'No saved provider key available');
    }

    const { provider } = providerKey;
    let model = providerKey.defaultModel;
    if (parsedBody.data.model) {
      model = parsedBody.data.model;
    } else if (existingConversation && existingConversation.provider === provider) {
      model = existingConversation.model;
    }

    const priorMessages = existingConversation
      ? await loadRecentHistory(existingConversation.id)
      : [];

    const conversation =
      existingConversation ??
      (await prisma.agentConversation.create({
        data: {
          userId: session.user.id,
          title: parsedBody.data.message.slice(0, MAX_CONVERSATION_TITLE_LENGTH),
          provider,
          model,
        },
        select: {
          id: true,
          title: true,
          provider: true,
          model: true,
        },
      }));

    await prisma.agentMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'user',
        content: parsedBody.data.message,
      },
      select: { id: true },
    });

    // The reply language is the one saved on the user's profile (User.locale), read fresh every turn.
    const locale = resolveReplyLocale(user.locale, await getRequestLocale());
    const toolCatalog = getAgentToolCatalog(role);
    const systemPrompt = buildAgentSystemPrompt({
      locale,
      role,
      userName: user.name,
      // An admin without two-factor authentication only gets the user catalog (core rule).
      adminNeedsTwoFactor: role === 'user' && session.user.role === 'admin',
      twoFactorEnabled: user.twoFactorEnabled === true,
    });
    // Only the secure cards that apply to the account now; any other ui_ call is refused as unknown.
    const secureCardTools = getSecureCardToolDefinitions({
      twoFactorEnabled: user.twoFactorEnabled === true,
      hasPassword: await readHasPassword(session.user.id),
    });
    const offeredCardTools = new Set(secureCardTools.map((tool) => tool.name));
    const getOfferedCard = (toolName: string) =>
      offeredCardTools.has(toolName) ? getSecureCardKind(toolName) : null;
    const turnMessages: ChatMessage[] = [
      ...priorMessages,
      { role: 'user', content: parsedBody.data.message },
    ];

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const encoder = new TextEncoder();
        const emit = (event: string, data: unknown) => {
          controller.enqueue(encoder.encode(formatSseEvent(event, data)));
        };

        try {
          emit('conversation', {
            conversationId: conversation.id,
            title: conversation.title,
            provider,
            model,
          });

          let assistantText = '';
          const toolTrace: ToolTraceEntry[] = [];
          let streamErrored = false;

          for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
            let roundText = '';
            const roundToolCalls: ChatToolCall[] = [];

            for await (const event of streamChatWithGateway(
              gatewayConfig.config,
              {
                provider,
                encryptedKey: providerKey.encryptedKey,
                model,
                ...(parsedBody.data.reasoningEffort
                  ? { reasoningEffort: parsedBody.data.reasoningEffort }
                  : {}),
                system: systemPrompt,
                messages: turnMessages,
                tools: [...toolCatalog.definitions, ...secureCardTools],
              },
              { signal: request.signal },
            )) {
              if (event.event === 'text-delta') {
                roundText += event.data.delta;
                assistantText += event.data.delta;
                emit('text-delta', { delta: event.data.delta });
              } else if (event.event === 'tool-call') {
                roundToolCalls.push(event.data);
              } else if (event.event === 'error') {
                streamErrored = true;
                emit('error', { code: event.data.code });
                break;
              }
            }

            if (streamErrored || roundToolCalls.length === 0) {
              break;
            }

            turnMessages.push({
              role: 'assistant',
              content: roundText,
              toolCalls: roundToolCalls,
            });

            // UI tools only open a secure card in the browser; nothing runs here.
            for (const call of roundToolCalls) {
              const card = getOfferedCard(call.toolName);
              if (card) {
                openSecureCard({ call, card, emit, toolTrace, turnMessages });
              }
            }

            for (const call of roundToolCalls.filter((item) => !getOfferedCard(item.toolName))) {
              const actionRef = withActionName(toolCatalog.byName, call.toolName);
              emit('tool-status', {
                toolCallId: call.toolCallId,
                toolName: call.toolName,
                ...actionRef,
                status: 'running',
              });
              const outcome = await prepareOrExecuteToolCall(toolCatalog.byName, call);
              if (outcome.kind === 'confirmation_required') {
                const now = new Date();
                const expiresAt = new Date(now.getTime() + PENDING_ACTION_TTL_MS);
                await prisma.agentPendingAction.deleteMany({
                  where: {
                    userId: session.user.id,
                    status: 'pending',
                    expiresAt: { lte: now },
                  },
                });
                const pending = await prisma.agentPendingAction.create({
                  data: {
                    userId: session.user.id,
                    conversationId: conversation.id,
                    toolCallId: call.toolCallId,
                    actionName: outcome.actionName,
                    inputJson: JSON.stringify(outcome.validatedInput),
                    status: 'pending',
                    expiresAt,
                  },
                  select: { id: true, expiresAt: true },
                });
                emit('confirmation-required', {
                  pendingActionId: pending.id,
                  toolCallId: call.toolCallId,
                  actionName: outcome.actionName,
                  input: outcome.validatedInput,
                  expiresAt: pending.expiresAt.toISOString(),
                });
                toolTrace.push({
                  toolCallId: call.toolCallId,
                  toolName: call.toolName,
                  ...actionRef,
                  ok: true,
                });
                emit('tool-status', {
                  toolCallId: call.toolCallId,
                  toolName: call.toolName,
                  ...actionRef,
                  status: 'pending_confirmation',
                });
                turnMessages.push({
                  role: 'tool',
                  toolCallId: call.toolCallId,
                  toolName: call.toolName,
                  result: {
                    status: 'confirmation_required',
                    actionName: outcome.actionName,
                  },
                });
              } else {
                if (outcome.sensitiveOutputs.length > 0) {
                  emit('sensitive-output', {
                    toolCallId: call.toolCallId,
                    actionName: call.toolName,
                    items: outcome.sensitiveOutputs,
                  });
                }
                toolTrace.push({
                  toolCallId: call.toolCallId,
                  toolName: call.toolName,
                  ...actionRef,
                  ok: outcome.ok,
                });
                emit('tool-status', {
                  toolCallId: call.toolCallId,
                  toolName: call.toolName,
                  ...actionRef,
                  status: outcome.ok ? 'done' : 'error',
                });
                turnMessages.push({
                  role: 'tool',
                  toolCallId: call.toolCallId,
                  toolName: call.toolName,
                  result: outcome.result,
                });
              }
            }
          }

          if (streamErrored) {
            return;
          }

          const savedAssistant = await prisma.agentMessage.create({
            data: {
              conversationId: conversation.id,
              role: 'assistant',
              content: assistantText,
              toolTraceJson: toolTrace.length > 0 ? JSON.stringify(toolTrace) : null,
            },
            select: { id: true },
          });

          await prisma.agentConversation.update({
            where: { id: conversation.id },
            data: {
              provider,
              model,
              updatedAt: new Date(),
            },
          });

          emit('done', {
            conversationId: conversation.id,
            messageId: savedAssistant.id,
          });
        } catch (error) {
          reportError(error, { area: 'agent.chat.stream' });
          emit('error', { code: 'PROVIDER_UNAVAILABLE' });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': NO_STORE_HEADER,
      },
    });
  } catch (error) {
    reportError(error, { area: 'agent.chat' });
    return jsonError(500, 'UNEXPECTED_ERROR', 'Unexpected error');
  }
}
