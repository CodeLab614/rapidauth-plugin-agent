import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../messages';
import {
  actionFailure,
  actionSuccess,
  mapGatewayKeyTestError,
  providerOnlyInputSchema,
  requireActiveUser,
  saveProviderKeyInputSchema,
  testProviderKeyInputSchema,
  updateProviderModelInputSchema,
} from './shared';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  findUser: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mocks.findUser,
    },
  },
}));

describe('actions/shared', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds success and error action results consistently', () => {
    expect(actionSuccess('Saved', { ok: true })).toEqual({
      response: 'success',
      message: 'Saved',
      data: { ok: true },
    });
    expect(actionFailure('Failed')).toEqual({
      response: 'error',
      message: 'Failed',
      data: null,
    });
  });

  it('requires an authenticated session and an active user status', async () => {
    const messages = agentMessages.en;

    mocks.getSession.mockResolvedValueOnce(null);
    await expect(requireActiveUser(messages)).resolves.toEqual({
      ok: false,
      message: messages.errors.session,
    });

    mocks.getSession.mockResolvedValueOnce({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValueOnce(null);
    await expect(requireActiveUser(messages)).resolves.toEqual({
      ok: false,
      message: messages.errors.inactive,
    });

    mocks.getSession.mockResolvedValueOnce({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValueOnce({ status: 'inactive' });
    await expect(requireActiveUser(messages)).resolves.toEqual({
      ok: false,
      message: messages.errors.inactive,
    });

    mocks.getSession.mockResolvedValueOnce({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValueOnce({ status: 'active' });
    await expect(requireActiveUser(messages)).resolves.toEqual({
      ok: true,
      userId: 'user-1',
    });
    expect(mocks.findUser).toHaveBeenLastCalledWith({
      where: { id: 'user-1' },
      select: { status: true },
    });
  });

  it.each([
    ['INVALID_REQUEST', 'invalid'],
    ['UNAUTHORIZED', 'unauthorized'],
    ['DECRYPT_FAILED', 'decryptFailed'],
    ['INVALID_KEY', 'invalidKey'],
    ['PROVIDER_UNAVAILABLE', 'providerUnavailable'],
    ['GATEWAY_UNREACHABLE', 'gatewayUnreachable'],
  ] as const)('maps gateway error code %s to localized errors.%s', (code, key) => {
    expect(mapGatewayKeyTestError(code, agentMessages.en)).toBe(agentMessages.en.errors[key]);
    expect(mapGatewayKeyTestError(code, agentMessages.es)).toBe(agentMessages.es.errors[key]);
  });

  it('validates action inputs and rejects extra fields', () => {
    expect(
      testProviderKeyInputSchema.safeParse({
        provider: 'openai',
        apiKey: 'sk-test-1234',
      }).success,
    ).toBe(true);
    expect(
      testProviderKeyInputSchema.safeParse({
        provider: 'openai',
        apiKey: 'sk-test-1234',
        extra: true,
      }).success,
    ).toBe(false);

    expect(
      saveProviderKeyInputSchema.safeParse({
        trialId: ' trial-1 ',
        modelId: ' gpt-4.1 ',
      }),
    ).toEqual({
      success: true,
      data: { trialId: 'trial-1', modelId: 'gpt-4.1' },
    });
    expect(saveProviderKeyInputSchema.safeParse({ trialId: '   ', modelId: 'm' }).success).toBe(
      false,
    );

    expect(providerOnlyInputSchema.safeParse({ provider: 'anthropic' }).success).toBe(true);
    expect(providerOnlyInputSchema.safeParse({ provider: 'other' }).success).toBe(false);

    expect(
      updateProviderModelInputSchema.safeParse({
        provider: 'google',
        modelId: ' gemini-2.5-pro ',
        modelName: ' Gemini 2.5 Pro ',
      }),
    ).toEqual({
      success: true,
      data: {
        provider: 'google',
        modelId: 'gemini-2.5-pro',
        modelName: 'Gemini 2.5 Pro',
      },
    });
    expect(
      updateProviderModelInputSchema.safeParse({
        provider: 'google',
        modelId: 'm',
        modelName: 'a'.repeat(201),
      }).success,
    ).toBe(false);
  });
});
