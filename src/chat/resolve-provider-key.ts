import { prisma } from '@/lib/prisma';
import type { ChatMessage } from '../gateway/chat-stream';
import { agentProviderSchema } from '../gateway/contract';
import type { AgentProvider } from '../gateway/contract';

// Resolved user provider key ready to forward to the gateway.
export interface ResolvedProviderKey {
  provider: AgentProvider;
  encryptedKey: string;
  defaultModel: string;
}

// Maximum number of prior messages loaded into model context per turn.
const MAX_HISTORY_MESSAGES = 40;

/**
 * Resolves a user's saved encrypted key, preferring an explicit provider, then
 * the conversation provider, and finally the most recently updated saved key.
 */
export async function resolveProviderKey(
  userId: string,
  requestedProvider?: AgentProvider,
  conversationProvider?: string,
): Promise<ResolvedProviderKey | null> {
  if (requestedProvider) {
    const row = await prisma.agentProviderKey.findUnique({
      where: { userId_provider: { userId, provider: requestedProvider } },
      select: { provider: true, encryptedKey: true, defaultModel: true },
    });
    return row
      ? {
          provider: requestedProvider,
          encryptedKey: row.encryptedKey,
          defaultModel: row.defaultModel,
        }
      : null;
  }

  if (conversationProvider) {
    const parsedExisting = agentProviderSchema.safeParse(conversationProvider);
    if (parsedExisting.success) {
      const existingRow = await prisma.agentProviderKey.findUnique({
        where: { userId_provider: { userId, provider: parsedExisting.data } },
        select: { provider: true, encryptedKey: true, defaultModel: true },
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
    select: { provider: true, encryptedKey: true, defaultModel: true },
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
 * Loads up to 40 recent persisted messages in chronological order and maps them
 * into the gateway's chat-message format.
 */
export async function loadRecentHistory(conversationId: string): Promise<ChatMessage[]> {
  const rows = await prisma.agentMessage.findMany({
    where: { conversationId },
    select: { role: true, content: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: MAX_HISTORY_MESSAGES,
  });
  const history: ChatMessage[] = [];
  for (const row of rows.reverse()) {
    if (row.content.length > 0) {
      history.push({ role: row.role === 'assistant' ? 'assistant' : 'user', content: row.content });
    }
  }
  return history;
}
