import type { ChatMessage, ChatToolCall } from '../gateway/chat-stream';
import type { ToolTraceEntry } from './read-only-tools';
import {
  getSecureCardActionName,
  SECURE_CARD_TOOL_RESULT,
  type SecureCardKind,
} from './secure-cards';

// Everything needed to open one secure card during a chat turn.
export interface OpenSecureCardOptions {
  call: ChatToolCall;
  card: SecureCardKind;
  emit: (event: string, data: unknown) => void;
  toolTrace: ToolTraceEntry[];
  turnMessages: ChatMessage[];
}

/**
 * Handles a model call to a UI tool without running anything: tells the browser
 * to open the card, records the trace pill and gives the model a fixed result,
 * so passwords, codes and files never pass through the model or the history.
 */
export function openSecureCard({
  call,
  card,
  emit,
  toolTrace,
  turnMessages,
}: OpenSecureCardOptions): void {
  const actionName = getSecureCardActionName(card);
  emit('secure-card', { toolCallId: call.toolCallId, card });
  toolTrace.push({
    toolCallId: call.toolCallId,
    toolName: call.toolName,
    actionName,
    ok: true,
  });
  emit('tool-status', {
    toolCallId: call.toolCallId,
    toolName: call.toolName,
    actionName,
    status: 'done',
  });
  turnMessages.push({
    role: 'tool',
    toolCallId: call.toolCallId,
    toolName: call.toolName,
    result: SECURE_CARD_TOOL_RESULT,
  });
}
