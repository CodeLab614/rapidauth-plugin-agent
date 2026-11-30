import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readHasPassword } from './read-has-password';

const mocks = vi.hoisted(() => ({ findFirstAccount: vi.fn() }));

vi.mock('@/lib/prisma', () => ({
  prisma: { account: { findFirst: mocks.findFirstAccount } },
}));

describe('chat/read-has-password', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('looks for a credential account with a password and only selects its id', async () => {
    mocks.findFirstAccount.mockResolvedValueOnce({ id: 'acc-1' });

    await expect(readHasPassword('user-1')).resolves.toBe(true);
    expect(mocks.findFirstAccount).toHaveBeenCalledWith({
      where: { userId: 'user-1', providerId: 'credential', password: { not: null } },
      select: { id: true },
    });
  });

  it('returns false for social-only accounts', async () => {
    mocks.findFirstAccount.mockResolvedValueOnce(null);

    await expect(readHasPassword('user-2')).resolves.toBe(false);
  });
});
