import { describe, expect, it } from 'vitest';
import { toToolTrace } from './to-tool-trace';

describe('chat/to-tool-trace', () => {
  it('keeps pending confirmations as pending, errors as failed and drops running tools', () => {
    expect(
      toToolTrace([
        { toolCallId: 'a', toolName: 'users_list', actionName: 'users.list', status: 'done' },
        {
          toolCallId: 'b',
          toolName: 'users_set_role',
          actionName: 'users.setRole',
          status: 'pending_confirmation',
        },
        { toolCallId: 'c', toolName: 'users_get', status: 'error' },
        { toolCallId: 'd', toolName: 'users_get', status: 'running' },
      ]),
    ).toEqual([
      { toolCallId: 'a', toolName: 'users_list', actionName: 'users.list', ok: true },
      {
        toolCallId: 'b',
        toolName: 'users_set_role',
        actionName: 'users.setRole',
        ok: true,
        pendingConfirmation: true,
      },
      { toolCallId: 'c', toolName: 'users_get', actionName: undefined, ok: false },
    ]);
  });
});
