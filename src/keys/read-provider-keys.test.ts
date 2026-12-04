import { generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computePublicKeyFingerprint } from '../gateway/crypto';
import { readAgentKeysPageState } from './read-provider-keys';

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    agentProviderKey: {
      findMany: mocks.findMany,
    },
  },
}));

const { publicKey: primaryPublicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const { publicKey: rotatedPublicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const primaryFingerprint = computePublicKeyFingerprint(primaryPublicKey);
const rotatedFingerprint = computePublicKeyFingerprint(rotatedPublicKey);

const validEnv = {
  AGENT_GATEWAY_URL: 'https://gateway.example.com',
  AGENT_GATEWAY_TOKEN: 'super-secret-gateway-token-1234',
  AGENT_KEYS_PUBLIC_KEY: primaryPublicKey,
};

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('readAgentKeysPageState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findMany.mockResolvedValue([]);
  });

  it('returns not_configured with missing variables without calling fetch', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    mocks.findMany.mockResolvedValue([
      {
        id: 'key-1',
        provider: 'openai',
        last4: '9876',
        keyFingerprint: primaryFingerprint,
        defaultModel: 'gpt-4.1',
        defaultModelName: 'GPT-4.1',
        updatedAt: new Date('2026-11-29T01:00:00.000Z'),
      },
    ]);

    const state = await readAgentKeysPageState('user-1', {
      env: { AGENT_GATEWAY_URL: 'https://gateway.example.com' },
      fetchFn,
    });

    expect(fetchFn).not.toHaveBeenCalled();
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      select: {
        id: true,
        provider: true,
        last4: true,
        keyFingerprint: true,
        defaultModel: true,
        defaultModelName: true,
        updatedAt: true,
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 10,
    });
    expect(state).toEqual({
      gatewayStatus: 'not_configured',
      feedbackEnabled: false,
      gatewayFeatures: { feedback: false, performance: false, promptCache: false },
      missingVariables: ['AGENT_GATEWAY_TOKEN', 'AGENT_KEYS_PUBLIC_KEY'],
      gatewayVersion: null,
      keys: [
        {
          id: 'key-1',
          provider: 'openai',
          last4: '9876',
          defaultModel: 'gpt-4.1',
          defaultModelName: 'GPT-4.1',
          keyMismatch: false,
          updatedAt: '2026-11-29T01:00:00.000Z',
        },
      ],
    });
  });

  it('returns invalid_config when gateway environment variables are malformed', async () => {
    const fetchFn = vi.fn<typeof fetch>();

    const state = await readAgentKeysPageState('user-1', {
      env: {
        ...validEnv,
        AGENT_GATEWAY_URL: 'http://remote.example.com',
      },
      fetchFn,
    });

    expect(fetchFn).not.toHaveBeenCalled();
    expect(state).toEqual({
      gatewayStatus: 'invalid_config',
      feedbackEnabled: false,
      gatewayFeatures: { feedback: false, performance: false, promptCache: false },
      missingVariables: [],
      gatewayVersion: null,
      keys: [],
    });
  });

  it('loads ready gateway status and flags per-key fingerprint mismatches while skipping unknown providers', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      createJsonResponse({
        ok: true,
        version: '1.2.0',
        keyFingerprint: primaryFingerprint,
      }),
    );
    mocks.findMany.mockResolvedValue([
      {
        id: 'key-match',
        provider: 'anthropic',
        last4: '1234',
        keyFingerprint: primaryFingerprint,
        defaultModel: 'claude-sonnet-4-5',
        defaultModelName: 'Claude Sonnet 4.5',
        updatedAt: new Date('2026-11-29T02:00:00.000Z'),
      },
      {
        id: 'key-stale',
        provider: 'google',
        last4: '5678',
        keyFingerprint: rotatedFingerprint,
        defaultModel: 'gemini-2.5-pro',
        defaultModelName: 'Gemini 2.5 Pro',
        updatedAt: new Date('2026-11-29T01:30:00.000Z'),
      },
      {
        id: 'key-unknown',
        provider: 'legacy-provider',
        last4: '0000',
        keyFingerprint: primaryFingerprint,
        defaultModel: 'unknown-1',
        defaultModelName: 'Unknown',
        updatedAt: new Date('2026-11-29T01:00:00.000Z'),
      },
    ]);

    const state = await readAgentKeysPageState('user-1', {
      env: validEnv,
      fetchFn,
    });

    expect(state).toEqual({
      gatewayStatus: 'ready',
      feedbackEnabled: true,
      gatewayFeatures: { feedback: true, performance: true, promptCache: true },
      missingVariables: [],
      gatewayVersion: '1.2.0',
      keys: [
        {
          id: 'key-match',
          provider: 'anthropic',
          last4: '1234',
          defaultModel: 'claude-sonnet-4-5',
          defaultModelName: 'Claude Sonnet 4.5',
          keyMismatch: false,
          updatedAt: '2026-11-29T02:00:00.000Z',
        },
        {
          id: 'key-stale',
          provider: 'google',
          last4: '5678',
          defaultModel: 'gemini-2.5-pro',
          defaultModelName: 'Gemini 2.5 Pro',
          keyMismatch: true,
          updatedAt: '2026-11-29T01:30:00.000Z',
        },
      ],
    });
    expect(state.keys[0]).not.toHaveProperty('encryptedKey');
    expect(state.keys[0]).not.toHaveProperty('keyFingerprint');
  });

  it('marks all saved keys with keyMismatch when the gateway reports a different fingerprint', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      createJsonResponse({
        ok: true,
        version: '1.3.0',
        keyFingerprint: rotatedFingerprint,
      }),
    );
    mocks.findMany.mockResolvedValue([
      {
        id: 'key-1',
        provider: 'openrouter',
        last4: '4321',
        keyFingerprint: primaryFingerprint,
        defaultModel: 'openai/gpt-4.1',
        defaultModelName: 'GPT-4.1',
        updatedAt: new Date('2026-11-29T03:00:00.000Z'),
      },
    ]);

    const state = await readAgentKeysPageState('user-1', {
      env: validEnv,
      fetchFn,
    });

    expect(state).toEqual({
      gatewayStatus: 'key_mismatch',
      feedbackEnabled: true,
      gatewayFeatures: { feedback: true, performance: true, promptCache: true },
      missingVariables: [],
      gatewayVersion: '1.3.0',
      keys: [
        {
          id: 'key-1',
          provider: 'openrouter',
          last4: '4321',
          defaultModel: 'openai/gpt-4.1',
          defaultModelName: 'GPT-4.1',
          keyMismatch: true,
          updatedAt: '2026-11-29T03:00:00.000Z',
        },
      ],
    });
  });

  it('returns unreachable when the gateway health check fails', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new Error('network error'));

    const state = await readAgentKeysPageState('user-1', {
      env: validEnv,
      fetchFn,
    });

    expect(state).toEqual({
      gatewayStatus: 'unreachable',
      feedbackEnabled: false,
      gatewayFeatures: { feedback: false, performance: false, promptCache: false },
      missingVariables: [],
      gatewayVersion: null,
      keys: [],
    });
  });

  it('enables gateway features at their compatible versions', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    fetchFn
      .mockResolvedValueOnce(
        createJsonResponse({ ok: true, version: '0.5.0', keyFingerprint: primaryFingerprint }),
      )
      .mockResolvedValueOnce(
        createJsonResponse({ ok: true, version: '0.4.9', keyFingerprint: primaryFingerprint }),
      )
      .mockResolvedValueOnce(
        createJsonResponse({ ok: true, version: '0.6.0', keyFingerprint: primaryFingerprint }),
      )
      .mockResolvedValueOnce(
        createJsonResponse({ ok: true, version: '0.5.9', keyFingerprint: primaryFingerprint }),
      );

    const current = await readAgentKeysPageState('user-1', { env: validEnv, fetchFn });
    const older = await readAgentKeysPageState('user-1', { env: validEnv, fetchFn });
    const performance = await readAgentKeysPageState('user-1', { env: validEnv, fetchFn });
    const beforePerformance = await readAgentKeysPageState('user-1', { env: validEnv, fetchFn });

    expect(current.feedbackEnabled).toBe(true);
    expect(older.feedbackEnabled).toBe(false);
    expect(performance.gatewayFeatures.performance).toBe(true);
    expect(beforePerformance.gatewayFeatures.performance).toBe(false);
  });

  it.each([
    ['0.5.0-beta.1', false, false, false],
    ['0.5.1', true, false, false],
    ['0.6.0-beta.1', true, false, false],
    ['0.6.0', true, true, false],
    ['0.6.1', true, true, false],
    ['0.6.9', true, true, false],
    ['0.7.0-beta.1', true, true, false],
    ['0.7.0', true, true, true],
    ['0.7.2', true, true, true],
    ['1.0.0', true, true, true],
    ['latest', false, false, false],
    ['9007199254740993.0.0', false, false, false],
  ])(
    'compares gateway release version %s safely',
    async (version, expected, expectedPerformance, expectedPromptCache) => {
      const fetchFn = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          createJsonResponse({ ok: true, version, keyFingerprint: primaryFingerprint }),
        );

      const state = await readAgentKeysPageState('user-1', { env: validEnv, fetchFn });

      expect(state.feedbackEnabled).toBe(expected);
      expect(state.gatewayFeatures.performance).toBe(expectedPerformance);
      expect(state.gatewayFeatures.promptCache).toBe(expectedPromptCache);
    },
  );
});
