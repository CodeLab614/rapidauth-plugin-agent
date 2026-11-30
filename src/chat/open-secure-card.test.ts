import { describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '../gateway/chat-stream';
import { openSecureCard } from './open-secure-card';
import type { ToolTraceEntry } from './read-only-tools';
import { SECURE_CARD_TOOL_RESULT } from './secure-cards';

describe('chat/open-secure-card', () => {
  it('emits the card and its pill, records the trace and answers the model with a fixed result', () => {
    const emit = vi.fn();
    const toolTrace: ToolTraceEntry[] = [];
    const turnMessages: ChatMessage[] = [];

    openSecureCard({
      call: { toolCallId: 'tc-1', toolName: 'ui_change_password', input: { password: 'leak' } },
      card: 'changePassword',
      emit,
      toolTrace,
      turnMessages,
    });

    expect(emit.mock.calls).toEqual([
      ['secure-card', { toolCallId: 'tc-1', card: 'changePassword' }],
      [
        'tool-status',
        {
          toolCallId: 'tc-1',
          toolName: 'ui_change_password',
          actionName: 'ui.changePassword',
          status: 'done',
        },
      ],
    ]);
    expect(toolTrace).toEqual([
      {
        toolCallId: 'tc-1',
        toolName: 'ui_change_password',
        actionName: 'ui.changePassword',
        ok: true,
      },
    ]);
    expect(turnMessages).toEqual([
      {
        role: 'tool',
        toolCallId: 'tc-1',
        toolName: 'ui_change_password',
        result: SECURE_CARD_TOOL_RESULT,
      },
    ]);
    expect(JSON.stringify([emit.mock.calls, toolTrace, turnMessages])).not.toContain('leak');
  });
});
