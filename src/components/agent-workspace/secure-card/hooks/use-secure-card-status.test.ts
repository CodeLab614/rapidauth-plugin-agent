import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountComponent } from '../../../../testing/react-hook-runtime';
import { useSecureCardStatus } from './use-secure-card-status';
import type { SecureCardStatusHandle } from './use-secure-card-status';
import type { SecureCardKind } from '../../../../chat/secure-cards';

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock('react', async () => (await import('../../../../testing/react-hook-runtime')).reactMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

/** Mounts the hook for one card kind. */
function mount(card: SecureCardKind) {
  return mountComponent<SecureCardKind, SecureCardStatusHandle>(useSecureCardStatus, card);
}

describe('useSecureCardStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts open and refreshes the route when a two-step or avatar card finishes', () => {
    for (const card of ['enableTwoFactor', 'disableTwoFactor', 'uploadAvatar'] as const) {
      mocks.refresh.mockClear();
      const hook = mount(card);
      expect(hook.current.status).toBe('open');
      hook.current.complete();
      expect(hook.current.status).toBe('done');
      expect(mocks.refresh).toHaveBeenCalledTimes(1);
    }
  });

  it('does not refresh for the password and deletion cards', () => {
    for (const card of ['changePassword', 'deleteAccount'] as const) {
      const hook = mount(card);
      hook.current.complete();
      expect(hook.current.status).toBe('done');
    }
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('marks the card as cancelled without refreshing', () => {
    const hook = mount('enableTwoFactor');
    hook.current.cancel();
    expect(hook.current.status).toBe('cancelled');
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
