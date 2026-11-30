import type { LiveToolStatus } from '../components/agent-workspace/chat-message-list';
import type { ToolTraceEntry } from './read-only-tools';

/**
 * Turns the live tool pills of a finished (or stopped) turn into the trace kept
 * on the assistant message. An action waiting for confirmation is kept as
 * pending, not as failed, and tools still running are dropped.
 */
export function toToolTrace(items: LiveToolStatus[]): ToolTraceEntry[] {
  return items
    .filter((item) => item.status !== 'running')
    .map((item) => ({
      toolCallId: item.toolCallId,
      toolName: item.toolName,
      actionName: item.actionName,
      ok: item.status !== 'error',
      ...(item.status === 'pending_confirmation' ? { pendingConfirmation: true } : {}),
    }));
}
