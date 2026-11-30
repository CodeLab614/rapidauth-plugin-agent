import { describe, expect, it, vi } from 'vitest';
import type { GatewayConfig } from './config';
import {
  cancelDictationSession,
  chunkDictationSession,
  finishDictationSession,
  startDictationSession,
} from './dictation';

// Gateway settings used by the live dictation client tests.
const config: GatewayConfig = {
  baseUrl: 'https://gateway.example.com',
  token: 'secret-gateway-token-long-enough',
  publicKeyPem: 'pem',
  keyFingerprint: 'a'.repeat(64),
};

describe('gateway dictation sessions', () => {
  it('starts a session with the authenticated subject and validates the response', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          ok: true,
          sessionId: 'session-1',
          engine: 'parakeet',
          maxSeconds: 120,
          chunkMaxSeconds: 2,
        },
        { status: 201 },
      ),
    );

    await expect(startDictationSession(config, 'user-1', { fetchFn })).resolves.toEqual({
      ok: true,
      sessionId: 'session-1',
      maxSeconds: 120,
      chunkMaxSeconds: 2,
    });
    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://gateway.example.com/v1/audio/dictation/sessions',
    );
    expect(fetchFn.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: `Bearer ${config.token}`,
    });
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({
      subject: 'user-1',
      sampleRate: 16_000,
    });
  });

  it('treats an old gateway, unavailable gateway, and network failure as unavailable on start', async () => {
    for (const response of [new Response('', { status: 404 }), new Response('', { status: 503 })]) {
      await expect(
        startDictationSession(config, 'user-1', {
          fetchFn: vi.fn<typeof fetch>().mockResolvedValue(response),
        }),
      ).resolves.toEqual({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
    }
    await expect(
      startDictationSession(config, 'user-1', {
        fetchFn: vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')),
      }),
    ).resolves.toEqual({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
  });

  it('requires the contract success status for every operation', async () => {
    await expect(
      startDictationSession(config, 'user-1', {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(
          Response.json(
            {
              ok: true,
              sessionId: 'session-1',
              engine: 'parakeet',
              maxSeconds: 120,
              chunkMaxSeconds: 2,
            },
            { status: 200 },
          ),
        ),
      }),
    ).resolves.toEqual({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
  });

  it('sends ordered audio chunks and validates partial and final text', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ ok: true, seq: 0, partial: 'hola', finals: ['buenos días'] }),
      );
    await expect(
      chunkDictationSession(config, 'session-1', 'user-1', 0, 'AAAA', { fetchFn }),
    ).resolves.toEqual({ ok: true, seq: 0, partial: 'hola', finals: ['buenos días'] });
    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://gateway.example.com/v1/audio/dictation/sessions/session-1/chunks',
    );
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({
      subject: 'user-1',
      seq: 0,
      audio: 'AAAA',
    });
  });

  it('finishes and cancels a session with validated responses', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ok: true, finals: ['hola'], text: 'hola' }))
      .mockResolvedValueOnce(Response.json({ ok: true }));
    await expect(finishDictationSession(config, 's/1', 'user-1', { fetchFn })).resolves.toEqual({
      ok: true,
      finals: ['hola'],
      text: 'hola',
    });
    await expect(cancelDictationSession(config, 's/1', 'user-1', { fetchFn })).resolves.toEqual({
      ok: true,
    });
    expect(fetchFn.mock.calls[0][0]).toContain('/sessions/s%2F1/finish');
    expect(fetchFn.mock.calls[1][0]).toContain('/sessions/s%2F1/cancel');
  });

  it('uses global fetch when no override is provided', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ok: true, seq: 0, partial: 'hola', finals: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(chunkDictationSession(config, 'session-1', 'user-1', 0, 'AAAA')).resolves.toEqual({
      ok: true,
      seq: 0,
      partial: 'hola',
      finals: [],
    });

    expect(fetchFn).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('returns gateway errors from finish and cancel without exposing messages', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json(
          { ok: false, code: 'DICTATION_SESSION_NOT_FOUND', message: 'internal detail' },
          { status: 404 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json(
          { ok: false, code: 'DICTATION_SESSION_NOT_FOUND', message: 'internal detail' },
          { status: 404 },
        ),
      );

    await expect(
      finishDictationSession(config, 'session-1', 'user-1', { fetchFn }),
    ).resolves.toEqual({ ok: false, code: 'DICTATION_SESSION_NOT_FOUND' });
    await expect(
      cancelDictationSession(config, 'session-1', 'user-1', { fetchFn }),
    ).resolves.toEqual({ ok: false, code: 'DICTATION_SESSION_NOT_FOUND' });
  });

  it('maps all declared gateway errors without returning gateway messages', async () => {
    const errors = [
      'INVALID_REQUEST',
      'UNAUTHORIZED',
      'DECRYPT_FAILED',
      'INVALID_KEY',
      'PROVIDER_UNAVAILABLE',
      'AUDIO_TOO_LONG',
      'TRANSCRIPTION_UNAVAILABLE',
      'DICTATION_SESSION_NOT_FOUND',
    ];
    for (const code of errors) {
      const fetchFn = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json({ ok: false, code, message: 'internal detail' }, { status: 400 }),
        );
      const result = await chunkDictationSession(config, 's1', 'u1', 0, 'AAAA', { fetchFn });
      expect(result).toEqual({ ok: false, code });
      expect(JSON.stringify(result)).not.toContain('internal detail');
    }
  });

  it('returns unavailable for malformed success and error responses', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ok: true }))
      .mockResolvedValueOnce(Response.json({ ok: false, code: 'UNKNOWN', message: 'x' }));
    await expect(
      chunkDictationSession(config, 's1', 'u1', 0, 'AAAA', { fetchFn }),
    ).resolves.toEqual({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
    await expect(
      chunkDictationSession(config, 's1', 'u1', 0, 'AAAA', { fetchFn }),
    ).resolves.toEqual({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
  });

  it('returns unavailable when the gateway body cannot be parsed as JSON', async () => {
    const response = new Response('not-json', { status: 200 });
    vi.spyOn(response, 'json').mockRejectedValue(new SyntaxError('invalid JSON'));

    await expect(
      chunkDictationSession(config, 's1', 'u1', 0, 'AAAA', {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(response),
      }),
    ).resolves.toEqual({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
  });
});
