import type { StreamingAssistantState } from '../components/agent-workspace/chat-message-list';

/**
 * Holds back the cards (confirmations and secure cards) that the reply being
 * streamed has opened, so they appear below the finished answer instead of
 * before it. Cards from earlier turns stay visible.
 */
export function hideCurrentTurnCards<T extends { toolCallId: string }>(
  items: T[],
  streamingAssistant: StreamingAssistantState | null,
): T[] {
  if (!streamingAssistant) {
    return items;
  }
  const currentTurn = new Set(streamingAssistant.toolStatuses.map((item) => item.toolCallId));
  return items.filter((item) => !currentTurn.has(item.toolCallId));
}
