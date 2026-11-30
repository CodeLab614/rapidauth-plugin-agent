import { describe, expect, it, vi } from 'vitest';
import type { GatewayConfigResult } from './config';
import { sendTelemetryEvents, sendTelemetryScore } from './telemetry';

const configuredGateway: GatewayConfigResult = {
  configured: true,
  config: {
    baseUrl: 'https://gateway.example.com',
    token: 'gateway-token-with-more-than-16-characters',
    publicKeyPem: 'not-used-here',
    keyFingerprint: 'a'.repeat(64),
  },
};

const eventPayload = {
  turnId: '1'.repeat(32),
  sessionId: 'conversation-1',
  userId: 'a'.repeat(64),
  events: [
    {
      type: 'tool' as const,
      toolCallId: 'call-1',
      actionName: 'users.list',
      startedAt: '2026-11-30T10:00:00.000Z',
      durationMs: 18,
      outcome: 'executed' as const,
    },
  ],
};

describe('gateway/telemetry', () => {
  it('sends validated event batches with Bearer auth and ignores a legacy 404', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));

    await expect(
      sendTelemetryEvents(configuredGateway, eventPayload, { fetchFn }),
    ).resolves.toBeUndefined();

    expect(fetchFn).toHaveBeenCalledWith(
      'https://gateway.example.com/v1/telemetry/events',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: `Bearer ${configuredGateway.config.token}`,
          'Content-Type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(eventPayload),
      }),
    );
  });

  it('sends validated feedback scores to the score endpoint', async () => {
    const score = {
      turnId: '2'.repeat(32),
      sessionId: 'conversation-1',
      userId: 'b'.repeat(64),
      name: 'user-feedback' as const,
      value: -1 as const,
      comment: 'Not helpful',
    };
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 202 }));

    await expect(sendTelemetryScore(configuredGateway, score, { fetchFn })).resolves.toBe(true);

    expect(fetchFn).toHaveBeenCalledWith(
      'https://gateway.example.com/v1/telemetry/scores',
      expect.objectContaining({ body: JSON.stringify(score) }),
    );
  });

  it('uses global fetch when no transport override is supplied', async () => {
    const originalFetch = globalThis.fetch;
    const globalFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 202 }));
    globalThis.fetch = globalFetch;
    try {
      await sendTelemetryEvents(configuredGateway, eventPayload);
    } finally {
      globalThis.fetch = originalFetch;
    }
    expect(globalFetch).toHaveBeenCalledTimes(1);
  });

  it('returns silently for missing configuration, invalid payloads, network failures, and 404s', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('network down'))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));

    await expect(
      sendTelemetryEvents(
        { configured: false, reason: 'missing', missing: ['AGENT_GATEWAY_URL'] },
        eventPayload,
        { fetchFn },
      ),
    ).resolves.toBeUndefined();
    await expect(
      sendTelemetryEvents(configuredGateway, { ...eventPayload, turnId: 'invalid' }, { fetchFn }),
    ).resolves.toBeUndefined();
    await expect(
      sendTelemetryEvents(configuredGateway, eventPayload, { fetchFn }),
    ).resolves.toBeUndefined();
    await expect(
      sendTelemetryScore(
        configuredGateway,
        {
          turnId: '3'.repeat(32),
          sessionId: 'conversation-1',
          userId: 'c'.repeat(64),
          name: 'user-feedback',
          value: 1,
        },
        { fetchFn },
      ),
    ).resolves.toBe(false);
    await expect(
      sendTelemetryScore(configuredGateway, {
        turnId: '4'.repeat(32),
        sessionId: 'conversation-1',
        userId: 'd'.repeat(64),
        name: 'user-feedback',
        value: 1,
        comment: 'x'.repeat(501),
      }),
    ).resolves.toBe(false);

    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('returns false when the gateway configuration object is malformed', async () => {
    const malformedGateway = new Proxy(
      {},
      {
        get() {
          throw new Error('unreadable gateway config');
        },
      },
    ) as GatewayConfigResult;

    await expect(
      sendTelemetryScore(malformedGateway, {
        turnId: '5'.repeat(32),
        sessionId: 'conversation-1',
        userId: 'e'.repeat(64),
        name: 'user-feedback',
        value: 1,
      }),
    ).resolves.toBe(false);
  });
});
