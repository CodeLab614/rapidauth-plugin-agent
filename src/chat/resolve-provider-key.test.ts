import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadRecentHistory, resolveProviderKey } from './resolve-provider-key';

const mocks = vi.hoisted(() => ({
  findUniqueKey: vi.fn(),
  findFirstKey: vi.fn(),
  findManyMessages: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    agentProviderKey: { findUnique: mocks.findUniqueKey, findFirst: mocks.findFirstKey },
    agentMessage: { findMany: mocks.findManyMessages },
  },
}));

describe('chat/resolve-provider-key', () => {
  beforeEach(() => vi.clearAllMocks());

  it('resolves an explicit provider, the conversation provider, or the latest valid saved key', async () => {
    const key = { provider: 'openai', encryptedKey: 'cipher', defaultModel: 'gpt-4.1' };
    mocks.findUniqueKey.mockResolvedValueOnce(key);
    expect(await resolveProviderKey('user-1', 'openai')).toEqual(key);

    mocks.findUniqueKey.mockResolvedValueOnce(key);
    expect(await resolveProviderKey('user-1', undefined, 'openai')).toEqual(key);

    mocks.findUniqueKey.mockResolvedValueOnce(null);
    mocks.findFirstKey.mockResolvedValueOnce(key);
    expect(await resolveProviderKey('user-1', undefined, 'legacy')).toEqual(key);
  });

  it('returns null for missing or invalid saved keys', async () => {
    mocks.findUniqueKey.mockResolvedValueOnce(null);
    expect(await resolveProviderKey('user-1', 'google')).toBeNull();

    mocks.findFirstKey.mockResolvedValueOnce(null);
    expect(await resolveProviderKey('user-1')).toBeNull();

    mocks.findFirstKey.mockResolvedValueOnce({
      provider: 'legacy-provider',
      encryptedKey: 'cipher',
      defaultModel: 'unknown',
    });
    expect(await resolveProviderKey('user-1')).toBeNull();
  });

  it('loads recent messages chronologically, excludes empty content, and normalizes roles', async () => {
    mocks.findManyMessages.mockResolvedValue([
      { role: 'assistant', content: 'answer' },
      { role: 'system', content: '' },
      { role: 'user', content: 'question' },
    ]);

    expect(await loadRecentHistory('conversation-1')).toEqual([
      { role: 'user', content: 'question' },
      { role: 'assistant', content: 'answer' },
    ]);
    expect(mocks.findManyMessages).toHaveBeenCalledWith({
      where: { conversationId: 'conversation-1' },
      select: { role: true, content: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 40,
    });
  });
});
