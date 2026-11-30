import { describe, expect, it, vi } from 'vitest';

import {
  checkGatewayHealth,
  DEFAULT_GATEWAY_TIMEOUT_MS,
  testEncryptedKeyWithGateway,
  TRANSCRIPTION_TIMEOUT_MS,
  transcribeAudioWithGateway,
} from './client';
import type { GatewayConfig } from './config';

describe('gateway/client', () => {
  const localFingerprint = 'a'.repeat(64);
  const otherFingerprint = 'b'.repeat(64);
  const config: GatewayConfig = {
    baseUrl: 'https://gateway.example.com',
    token: 'super-secret-gateway-bearer-token-1234',
    publicKeyPem: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
    keyFingerprint: localFingerprint,
  };

  it('exports the default 12-second gateway timeout', () => {
    expect(DEFAULT_GATEWAY_TIMEOUT_MS).toBe(12_000);
  });

  describe('checkGatewayHealth', () => {
    it('returns ok when GET /v1/health succeeds and the fingerprint matches', async () => {
      const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            version: '0.1.0',
            keyFingerprint: localFingerprint,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

      const status = await checkGatewayHealth(config, {
        fetchFn,
        timeoutMs: 2500,
      });

      expect(status).toEqual({
        status: 'ok',
        version: '0.1.0',
        keyFingerprint: localFingerprint,
      });
      expect(fetchFn).toHaveBeenCalledTimes(1);
      const [url, init] = fetchFn.mock.calls[0];
      expect(url).toBe('https://gateway.example.com/v1/health');
      expect(init?.method).toBe('GET');
      expect(init?.headers).toEqual({ accept: 'application/json' });
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    });

    it('returns key_mismatch when the gateway reports a different public key fingerprint', async () => {
      const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            version: '0.1.0',
            keyFingerprint: otherFingerprint,
          }),
          { status: 200 },
        ),
      );

      const status = await checkGatewayHealth(config, { fetchFn });

      expect(status).toEqual({
        status: 'key_mismatch',
        version: '0.1.0',
        gatewayFingerprint: otherFingerprint,
        localFingerprint,
      });
    });

    it('returns unreachable on non-200 status, malformed JSON, invalid schema, or network error', async () => {
      const non200Fetch = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('Service Unavailable', { status: 503 }));
      expect(await checkGatewayHealth(config, { fetchFn: non200Fetch })).toEqual({
        status: 'unreachable',
      });

      const malformedJsonFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('not-json', { status: 200 }));
      expect(await checkGatewayHealth(config, { fetchFn: malformedJsonFetch })).toEqual({
        status: 'unreachable',
      });

      const invalidSchemaFetch = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ ok: true, version: '0.1.0' }), {
          status: 200,
        }),
      );
      expect(await checkGatewayHealth(config, { fetchFn: invalidSchemaFetch })).toEqual({
        status: 'unreachable',
      });

      const networkErrorFetch = vi
        .fn<typeof fetch>()
        .mockRejectedValue(new TypeError('connect ECONNREFUSED'));
      expect(await checkGatewayHealth(config, { fetchFn: networkErrorFetch })).toEqual({
        status: 'unreachable',
      });
    });
  });

  describe('testEncryptedKeyWithGateway', () => {
    const payload = {
      provider: 'anthropic' as const,
      encryptedKey: 'ZW5jcnlwdGVkLXNlY3JldC1rZXktY2lwaGVydGV4dA==',
    };

    it('sends Bearer token and payload to POST /v1/keys/test and returns validated models on 200', async () => {
      const models = [
        { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet' },
        { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
      ];
      const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ ok: true, models }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

      const result = await testEncryptedKeyWithGateway(config, payload, {
        fetchFn,
        timeoutMs: 4000,
      });

      expect(result).toEqual({ ok: true, models });
      expect(fetchFn).toHaveBeenCalledTimes(1);
      const [url, init] = fetchFn.mock.calls[0];
      expect(url).toBe('https://gateway.example.com/v1/keys/test');
      expect(init?.method).toBe('POST');
      expect(init?.headers).toEqual({
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        accept: 'application/json',
      });
      expect(init?.body).toBe(JSON.stringify(payload));
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    });

    it('maps structured gateway error responses without exposing tokens or ciphertexts', async () => {
      const errorCases = [
        { status: 400, code: 'INVALID_REQUEST' },
        { status: 401, code: 'UNAUTHORIZED' },
        { status: 422, code: 'DECRYPT_FAILED' },
        { status: 422, code: 'INVALID_KEY' },
        { status: 502, code: 'PROVIDER_UNAVAILABLE' },
      ] as const;

      for (const errorCase of errorCases) {
        const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
          new Response(
            JSON.stringify({
              ok: false,
              code: errorCase.code,
              message: 'Gateway error detail',
            }),
            { status: errorCase.status },
          ),
        );

        const result = await testEncryptedKeyWithGateway(config, payload, {
          fetchFn,
        });

        expect(result).toEqual({ ok: false, code: errorCase.code });
        const serialized = JSON.stringify(result);
        expect(serialized).not.toContain(config.token);
        expect(serialized).not.toContain(payload.encryptedKey);
      }
    });

    it('returns GATEWAY_UNREACHABLE on network error, malformed JSON, or unexpected payload', async () => {
      const networkErrorFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('timeout'));
      const networkResult = await testEncryptedKeyWithGateway(config, payload, {
        fetchFn: networkErrorFetch,
      });
      expect(networkResult).toEqual({ ok: false, code: 'GATEWAY_UNREACHABLE' });

      const nonJsonFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('<html>502 Bad Gateway</html>', { status: 502 }));
      expect(
        await testEncryptedKeyWithGateway(config, payload, {
          fetchFn: nonJsonFetch,
        }),
      ).toEqual({ ok: false, code: 'GATEWAY_UNREACHABLE' });

      const bad200Fetch = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ ok: true, models: 'invalid' }), {
          status: 200,
        }),
      );
      expect(
        await testEncryptedKeyWithGateway(config, payload, {
          fetchFn: bad200Fetch,
        }),
      ).toEqual({
        ok: false,
        code: 'GATEWAY_UNREACHABLE',
      });

      const unknownErrorFetch = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, code: 'UNKNOWN_CODE', message: 'fail' }), {
          status: 500,
        }),
      );
      expect(
        await testEncryptedKeyWithGateway(config, payload, {
          fetchFn: unknownErrorFetch,
        }),
      ).toEqual({ ok: false, code: 'GATEWAY_UNREACHABLE' });
    });

    it('uses global fetch when no fetchFn override is provided', async () => {
      const originalFetch = globalThis.fetch;
      const mockedGlobalFetch = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            version: '0.1.0',
            keyFingerprint: localFingerprint,
          }),
          { status: 200 },
        ),
      );
      globalThis.fetch = mockedGlobalFetch;

      try {
        expect(await checkGatewayHealth(config)).toEqual({
          status: 'ok',
          version: '0.1.0',
          keyFingerprint: localFingerprint,
        });

        mockedGlobalFetch.mockResolvedValueOnce(
          new Response(JSON.stringify({ ok: true, models: [] }), {
            status: 200,
          }),
        );
        expect(await testEncryptedKeyWithGateway(config, payload)).toEqual({
          ok: true,
          models: [],
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});

describe('gateway/client transcribeAudioWithGateway', () => {
  const config: GatewayConfig = {
    baseUrl: 'https://gateway.example.com',
    token: 'super-secret-gateway-bearer-token-1234',
    publicKeyPem: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
    keyFingerprint: 'a'.repeat(64),
  };
  const payload = { audio: 'AAAA', sampleRate: 16_000, language: 'es' as const };

  it('exports a 90-second transcription timeout', () => {
    expect(TRANSCRIPTION_TIMEOUT_MS).toBe(90_000);
  });

  it('posts audio with Bearer auth and returns the transcribed text', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true, text: 'hola', engine: 'local' }), { status: 200 }),
      );

    const result = await transcribeAudioWithGateway(config, payload, { fetchFn });

    expect(result).toEqual({ ok: true, text: 'hola', engine: 'local' });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://gateway.example.com/v1/audio/transcriptions');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${config.token}`);
    expect(JSON.parse(String(init?.body))).toEqual({
      audio: 'AAAA',
      sampleRate: 16_000,
      language: 'es',
    });
  });

  it('forwards the provider, key and model only when provider and key go together', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ ok: true, text: 'x', engine: 'openai' }), { status: 200 }),
      );

    const result = await transcribeAudioWithGateway(
      config,
      { audio: 'AAAA', sampleRate: 16_000, provider: 'openai', encryptedKey: 'CIPHER', model: 'm' },
      { fetchFn },
    );
    expect(result).toEqual({ ok: true, text: 'x', engine: 'openai' });
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({
      audio: 'AAAA',
      sampleRate: 16_000,
      provider: 'openai',
      encryptedKey: 'CIPHER',
      model: 'm',
    });

    await transcribeAudioWithGateway(
      config,
      { audio: 'AAAA', sampleRate: 16_000, provider: 'openai', encryptedKey: 'CIPHER' },
      { fetchFn },
    );
    expect(JSON.parse(String(fetchFn.mock.calls[1][1]?.body))).not.toHaveProperty('model');

    await transcribeAudioWithGateway(
      config,
      { audio: 'AAAA', sampleRate: 16_000, provider: 'openai' },
      { fetchFn },
    );
    expect(JSON.parse(String(fetchFn.mock.calls[2][1]?.body))).not.toHaveProperty('provider');
  });

  it('omits language when it is not provided and uses the global fetch by default', async () => {
    const originalFetch = globalThis.fetch;
    const mockedFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true, text: '', engine: 'local' }), { status: 200 }),
      );
    globalThis.fetch = mockedFetch;
    try {
      await transcribeAudioWithGateway(config, { audio: 'AAAA', sampleRate: 16_000 });
      expect(JSON.parse(String(mockedFetch.mock.calls[0][1]?.body))).toEqual({
        audio: 'AAAA',
        sampleRate: 16_000,
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('maps gateway errors, malformed bodies and network failures', async () => {
    const error = (code: string, status: number) =>
      new Response(JSON.stringify({ ok: false, code, message: 'x' }), { status });

    expect(
      await transcribeAudioWithGateway(config, payload, {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(error('AUDIO_TOO_LONG', 413)),
      }),
    ).toEqual({ ok: false, code: 'AUDIO_TOO_LONG' });
    expect(
      await transcribeAudioWithGateway(config, payload, {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(error('TRANSCRIPTION_UNAVAILABLE', 503)),
      }),
    ).toEqual({ ok: false, code: 'TRANSCRIPTION_UNAVAILABLE' });
    expect(
      await transcribeAudioWithGateway(config, payload, {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(new Response('nope', { status: 200 })),
      }),
    ).toEqual({ ok: false, code: 'GATEWAY_UNREACHABLE' });
    expect(
      await transcribeAudioWithGateway(config, payload, {
        fetchFn: vi
          .fn<typeof fetch>()
          .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 })),
      }),
    ).toEqual({ ok: false, code: 'GATEWAY_UNREACHABLE' });
    expect(
      await transcribeAudioWithGateway(config, payload, {
        fetchFn: vi.fn<typeof fetch>().mockRejectedValue(new Error('down')),
      }),
    ).toEqual({ ok: false, code: 'GATEWAY_UNREACHABLE' });
  });
});
