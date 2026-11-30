import type { ConversationSummary } from '../../actions/conversations';
import type { SensitiveOutputItem } from '../../chat/action-tools';
import type { AgentProvider } from '../../gateway/contract';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import type { LiveToolStatus } from './chat-message-list';

/**
 * Moves a conversation summary to the top of the list, replacing any older copy,
 * so the most recently used chat always leads the conversations panel.
 */
export function upsertConversation(
  list: ConversationSummary[],
  summary: ConversationSummary,
): ConversationSummary[] {
  return [summary, ...list.filter((item) => item.id !== summary.id)];
}

/**
 * Appends dictated text to the composer draft, adding one space only when the
 * draft does not already end in whitespace, so dictation never glues words.
 */
export function appendDictatedText(existingText: string, dictatedText: string): string {
  const trimmed = dictatedText.trim();
  if (trimmed.length === 0) {
    return existingText;
  }
  if (existingText.length === 0) {
    return trimmed;
  }
  return /\s$/.test(existingText) ? `${existingText}${trimmed}` : `${existingText} ${trimmed}`;
}

/**
 * Picks the best available connected provider, preferring the active conversation's
 * provider when still connected and otherwise falling back to the first saved key.
 */
export function resolveInitialProvider(
  keys: ProviderKeySummary[],
  conversationProvider?: string | null,
): AgentProvider | '' {
  if (conversationProvider) {
    const matched = keys.find((item) => item.provider === conversationProvider);
    if (matched) {
      return matched.provider;
    }
  }
  return keys[0]?.provider ?? '';
}

/**
 * Updates an existing tool status entry in-place or appends a newly started tool call.
 */
export function upsertLiveToolStatus(
  items: LiveToolStatus[],
  next: LiveToolStatus,
): LiveToolStatus[] {
  const index = items.findIndex((item) => item.toolCallId === next.toolCallId);
  if (index === -1) {
    return [...items, next];
  }
  const updated = [...items];
  updated[index] = next;
  return updated;
}

/**
 * Reads an optional closed error code from a non-200 chat JSON error response.
 */
export async function readHttpErrorCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    if (
      typeof body === 'object' &&
      body !== null &&
      'code' in body &&
      typeof body.code === 'string'
    ) {
      return body.code;
    }
  } catch {
    // Non-JSON responses fall back to the generic localized stream error message.
  }
  return null;
}

/**
 * Appends newly received browser-only sensitive output entries while skipping exact duplicates.
 */
export function mergeSensitiveOutputs(
  previous: SensitiveOutputItem[],
  incoming: SensitiveOutputItem[],
): SensitiveOutputItem[] {
  if (incoming.length === 0) {
    return previous;
  }
  const seen = new Set(previous.map((item) => `${item.key}:${item.value}`));
  const next = [...previous];
  for (const item of incoming) {
    const id = `${item.key}:${item.value}`;
    if (!seen.has(id)) {
      seen.add(id);
      next.push(item);
    }
  }
  return next;
}
