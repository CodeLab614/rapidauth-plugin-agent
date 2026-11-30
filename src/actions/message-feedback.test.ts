import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../messages';
import { rateAssistantMessageAction } from './message-feedback';

const mocks = vi.hoisted(() => ({
  getRequestLocale: vi.fn(),
  reportError: vi.fn(),
  requireActiveUser: vi.fn(),
  readGatewayConfig: vi.fn(),
  sendTelemetryScore: vi.fn(),
  findFirstMessage: vi.fn(),
}));

vi.mock('@/lib/i18n/project-locale', () => ({ PROJECT_LOCALE: 'en' }));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: mocks.getRequestLocale }));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('@/lib/prisma', () => ({
  prisma: { agentMessage: { findFirst: mocks.findFirstMessage } },
}));
vi.mock('../actions/shared', () => ({
  actionFailure: (message: string) => ({ response: 'error', message, data: null }),
  actionSuccess: (message: string, data: unknown) => ({ response: 'success', message, data }),
  requireActiveUser: mocks.requireActiveUser,
}));
vi.mock('../gateway/config', () => ({ readGatewayConfig: mocks.readGatewayConfig }));
vi.mock('../gateway/telemetry', () => ({ sendTelemetryScore: mocks.sendTelemetryScore }));

describe('rateAssistantMessageAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestLocale.mockResolvedValue('en');
    mocks.requireActiveUser.mockResolvedValue({ ok: true, userId: 'user-1' });
    mocks.readGatewayConfig.mockReturnValue({
      configured: true,
      config: {
        baseUrl: 'https://gateway.example.com',
        token: 'gateway-token',
        keyFingerprint: 'fingerprint',
      },
    });
    mocks.findFirstMessage.mockResolvedValue({
      id: 'message-1',
      conversationId: 'conversation-1',
      telemetryTurnId: 'a'.repeat(32),
    });
    mocks.sendTelemetryScore.mockResolvedValue(true);
  });

  it('sends a hashed-user score for an owned assistant message and trims the comment to 500 chars', async () => {
    const comment = `  ${'x'.repeat(510)}  `;
    const result = await rateAssistantMessageAction({ messageId: 'message-1', value: -1, comment });

    expect(result).toEqual({
      response: 'success',
      message: agentMessages.en.success.feedbackSent,
      data: { success: true },
    });
    expect(mocks.findFirstMessage).toHaveBeenCalledWith({
      where: {
        id: 'message-1',
        role: 'assistant',
        conversation: { userId: 'user-1' },
      },
      select: { id: true, conversationId: true, telemetryTurnId: true },
    });
    expect(mocks.sendTelemetryScore).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        turnId: 'a'.repeat(32),
        sessionId: 'conversation-1',
        userId: expect.stringMatching(/^[a-f0-9]{64}$/),
        name: 'user-feedback',
        value: -1,
        comment: 'x'.repeat(500),
      }),
    );
  });

  it('returns the shared session failure without looking up a message', async () => {
    mocks.requireActiveUser.mockResolvedValueOnce({ ok: false, message: 'Sign in.' });

    await expect(rateAssistantMessageAction({ messageId: 'message-1', value: 1 })).resolves.toEqual(
      {
        response: 'error',
        message: 'Sign in.',
        data: null,
      },
    );
    expect(mocks.findFirstMessage).not.toHaveBeenCalled();
  });

  it('rejects invalid input and messages without a telemetry turn id', async () => {
    await expect(rateAssistantMessageAction({ messageId: '', value: 0 })).resolves.toMatchObject({
      response: 'error',
      message: agentMessages.en.errors.invalid,
    });

    mocks.findFirstMessage.mockResolvedValueOnce({
      id: 'message-1',
      conversationId: 'conversation-1',
      telemetryTurnId: null,
    });
    await expect(
      rateAssistantMessageAction({ messageId: 'message-1', value: 1 }),
    ).resolves.toMatchObject({
      response: 'error',
      message: agentMessages.en.errors.conversationNotFound,
    });
    expect(mocks.sendTelemetryScore).not.toHaveBeenCalled();
  });

  it('returns a localized failure when telemetry is not configured or the gateway rejects it', async () => {
    mocks.readGatewayConfig.mockReturnValueOnce({
      configured: false,
      reason: 'missing',
      missing: [],
    });
    await expect(
      rateAssistantMessageAction({ messageId: 'message-1', value: 1 }),
    ).resolves.toMatchObject({
      response: 'error',
      message: agentMessages.en.errors.telemetryUnavailable,
    });

    mocks.sendTelemetryScore.mockResolvedValueOnce(false);
    await expect(
      rateAssistantMessageAction({ messageId: 'message-1', value: 1 }),
    ).resolves.toMatchObject({
      response: 'error',
      message: agentMessages.en.errors.telemetryUnavailable,
    });
  });

  it('hides unexpected internal errors behind localized copy', async () => {
    mocks.findFirstMessage.mockRejectedValueOnce(new Error('database secret details'));

    await expect(rateAssistantMessageAction({ messageId: 'message-1', value: 1 })).resolves.toEqual(
      {
        response: 'error',
        message: agentMessages.en.errors.unexpected,
        data: null,
      },
    );
  });
});
