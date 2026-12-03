import { createHash } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';
import { PERFORMANCE_RESPONSE_FIXTURE } from '../testing/performance-response';
import { readPerformanceAction } from './read-performance';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRole: vi.fn(),
  readKeys: vi.fn(),
  readConfig: vi.fn(),
  fetch: vi.fn(),
  findMany: vi.fn(),
  findFirst: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/action-catalog/get-session-action-role', () => ({
  getSessionActionRole: mocks.getRole,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    agentMessage: { findMany: mocks.findMany, findFirst: mocks.findFirst },
  },
}));
vi.mock('../gateway/config', () => ({ readGatewayConfig: mocks.readConfig }));
vi.mock('../keys/read-provider-keys', () => ({
  readAgentKeysPageState: mocks.readKeys,
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.getSession.mockResolvedValue({ user: { id: 'viewer-id' } });
  mocks.getRole.mockResolvedValue('admin');
  mocks.readKeys.mockResolvedValue({
    gatewayStatus: 'ready',
    gatewayFeatures: { feedback: true, performance: true, promptCache: true },
    gatewayVersion: '0.6.0',
  });
  mocks.readConfig.mockReturnValue({
    configured: true,
    config: { baseUrl: 'https://gateway.example', token: 'private-token' },
  });
  mocks.findMany.mockResolvedValue([
    {
      conversationId: 'conversation-own',
      createdAt: new Date('2026-11-29T14:56:00.000Z'),
      telemetryTurnId: 'turn-own',
    },
  ]);
  mocks.findFirst.mockResolvedValue({ content: 'My private question' });
  mocks.fetch.mockResolvedValue(
    new Response(JSON.stringify(PERFORMANCE_RESPONSE_FIXTURE), { status: 200 }),
  );
});

it('blocks users without an admin session before reading any report', async () => {
  mocks.getSession.mockResolvedValueOnce(null);
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'forbidden',
  });
  mocks.getRole.mockResolvedValueOnce('user');
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'forbidden',
  });
  expect(mocks.readKeys).not.toHaveBeenCalled();
});

it('returns setup and older-gateway states before requesting the report', async () => {
  mocks.readKeys.mockResolvedValueOnce({ gatewayStatus: 'not_configured' });
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'not_configured',
  });

  mocks.readKeys.mockResolvedValueOnce({
    gatewayStatus: 'ready',
    gatewayFeatures: { performance: false },
    gatewayVersion: '0.5.0',
  });
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'gateway_old',
    gatewayVersion: '0.5.0',
  });

  mocks.readKeys.mockResolvedValueOnce({
    gatewayStatus: 'unreachable',
    gatewayFeatures: { performance: false },
    gatewayVersion: null,
  });
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'error',
  });
  expect(mocks.fetch).not.toHaveBeenCalled();
});

it('handles missing config, network errors, failed responses, malformed JSON, and no Langfuse', async () => {
  mocks.readConfig.mockReturnValueOnce({ configured: false });
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'not_configured',
  });

  mocks.fetch.mockRejectedValueOnce(new Error('private transport detail'));
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'error',
  });

  mocks.fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'error',
  });

  mocks.fetch.mockResolvedValueOnce(new Response('{', { status: 200 }));
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'error',
  });

  mocks.fetch.mockResolvedValueOnce(
    new Response(JSON.stringify({ ok: true, available: false, reason: 'not_configured' }), {
      status: 200,
    }),
  );
  await expect(readPerformanceAction('7d')).resolves.toEqual({
    status: 'not_configured',
  });
});

it('uses the selected range and sends only owned turn ids to the private message query', async () => {
  const viewerHash = createHash('sha256').update('viewer-id').digest('hex');
  const response = {
    ...PERFORMANCE_RESPONSE_FIXTURE,
    reviewTurns: PERFORMANCE_RESPONSE_FIXTURE.reviewTurns.map((turn) =>
      turn.userId === 'viewer-hash' ? { ...turn, userId: viewerHash } : turn,
    ),
  };
  mocks.fetch.mockResolvedValueOnce(new Response(JSON.stringify(response), { status: 200 }));
  const result = await readPerformanceAction('30d');

  expect(result.status).toBe('success');
  expect(mocks.fetch).toHaveBeenCalledWith(
    'https://gateway.example/v1/telemetry/performance?range=30d',
    expect.objectContaining({
      headers: expect.objectContaining({
        Authorization: 'Bearer private-token',
      }),
    }),
  );
  expect(mocks.findMany).toHaveBeenCalledWith({
    where: {
      role: 'assistant',
      telemetryTurnId: { in: ['turn-own', 'turn-missing'] },
      conversation: { userId: 'viewer-id' },
    },
    select: { conversationId: true, createdAt: true, telemetryTurnId: true },
  });
  expect(mocks.findFirst).toHaveBeenCalledWith({
    where: {
      conversationId: 'conversation-own',
      role: 'user',
      createdAt: { lt: new Date('2026-11-29T14:56:00.000Z') },
    },
    select: { content: true },
    orderBy: { createdAt: 'desc' },
  });
  if (result.status === 'success') {
    expect(result.data.questions[0]).toMatchObject({
      question: 'My private question',
    });
    expect(result.data.questions[1]).not.toHaveProperty('question');
    expect(result.data.response).not.toHaveProperty('reviewTurns');
    expect(result.data.response).not.toHaveProperty('recentDislikeComments');
    expect(JSON.stringify(result.data)).not.toContain(viewerHash);
    expect(JSON.stringify(result.data)).not.toContain('Private comment');
  }
});

it('defaults unknown periods to seven days', async () => {
  await readPerformanceAction('14d');
  expect(mocks.fetch).toHaveBeenCalledWith(
    'https://gateway.example/v1/telemetry/performance?range=7d',
    expect.any(Object),
  );
});
