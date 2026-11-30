import { describe, expect, it } from 'vitest';
import { hideCurrentTurnCards } from './hide-current-turn-cards';

describe('chat/hide-current-turn-cards', () => {
  const cards = [{ toolCallId: 'old' }, { toolCallId: 'new' }];

  it('shows every card when no reply is streaming', () => {
    expect(hideCurrentTurnCards(cards, null)).toEqual(cards);
  });

  it('holds back the cards opened by the reply being streamed', () => {
    expect(
      hideCurrentTurnCards(cards, {
        content: 'Partial answer',
        toolStatuses: [{ toolCallId: 'new', toolName: 'ui_change_password', status: 'done' }],
      }),
    ).toEqual([{ toolCallId: 'old' }]);
  });
});
