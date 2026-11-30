import { describe, expect, it, vi } from 'vitest';
import { mountComponent } from '../../../../testing/react-hook-runtime';
import { useSecureCards } from './use-secure-cards';
import type { SecureCardsHandle } from './use-secure-cards';

vi.mock('react', async () => (await import('../../../../testing/react-hook-runtime')).reactMock);

describe('useSecureCards', () => {
  it('collects cards in order and ignores a repeated tool call', () => {
    const hook = mountComponent<undefined, SecureCardsHandle>(useSecureCards, undefined);
    expect(hook.current.cards).toEqual([]);

    hook.current.openCard('tc-1', 'enableTwoFactor');
    hook.current.openCard('tc-2', 'uploadAvatar');
    hook.current.openCard('tc-1', 'enableTwoFactor');

    expect(hook.current.cards).toEqual([
      { toolCallId: 'tc-1', card: 'enableTwoFactor' },
      { toolCallId: 'tc-2', card: 'uploadAvatar' },
    ]);
  });
});
