import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './dictation';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestLocale: vi.fn(),
  reportError: vi.fn(),
  readGatewayConfig: vi.fn(),
  start: vi.fn(),
  chunk: vi.fn(),
  finish: vi.fn(),
  cancel: vi.fn(),
  findUser: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: mocks.getRequestLocale }));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: mocks.findUser } } }));
vi.mock('../gateway/config', () => ({ readGatewayConfig: mocks.readGatewayConfig }));
vi.mock('../gateway/dictation', () => ({
  startDictationSession: mocks.start,
  chunkDictationSession: mocks.chunk,
  finishDictationSession: mocks.finish,
  cancelDictationSession: mocks.cancel,
}));

// Configured test gateway used for server route requests.
const gatewayConfig = {
  configured: true as const,
  config: { baseUrl: 'https://gateway.example.com' },
};

/** Creates a request to the live dictation endpoint. */
function makeRequest(body: unknown): Request {
  return new Request('https://app.example.com/api/extensions/agent/dictation', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('api/dictation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.getRequestLocale.mockResolvedValue('es');
    mocks.findUser.mockResolvedValue({ status: 'active' });
    mocks.readGatewayConfig.mockReturnValue(gatewayConfig);
    mocks.start.mockResolvedValue({
      ok: true,
      sessionId: 's1',
      maxSeconds: 120,
      chunkMaxSeconds: 2,
    });
    mocks.chunk.mockResolvedValue({ ok: true, seq: 0, partial: 'hola', finals: [] });
    mocks.finish.mockResolvedValue({ ok: true, finals: ['hola'], text: 'hola' });
    mocks.cancel.mockResolvedValue({ ok: true });
  });

  it('requires an authenticated session and an active account', async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    expect((await POST(makeRequest({ action: 'start' }))).status).toBe(401);
    mocks.findUser.mockResolvedValueOnce({ status: 'suspended' });
    expect((await POST(makeRequest({ action: 'start' }))).status).toBe(403);
  });

  it('rejects invalid JSON, action shapes, oversized chunks and oversized bodies', async () => {
    for (const body of [
      'not json',
      {},
      { action: 'unknown' },
      { action: 'start', subject: 'attacker' },
      { action: 'chunk', sessionId: 's1', seq: -1, audio: 'AAAA' },
      { action: 'chunk', sessionId: 's1', seq: 0, audio: 'invalid!' },
      { action: 'chunk', sessionId: 's1', seq: 0, audio: 'A'.repeat(86_000) },
    ]) {
      expect((await POST(makeRequest(body))).status).toBe(400);
    }
    const oversized = new Request('https://app.example.com/api/extensions/agent/dictation', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: `{"action":"start","extra":"${'x'.repeat(100_000)}"}`,
    });
    expect((await POST(oversized)).status).toBe(413);
  });

  it('starts using the session user id and returns no-store response', async () => {
    const response = await POST(makeRequest({ action: 'start' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({
      ok: true,
      sessionId: 's1',
      maxSeconds: 120,
      chunkMaxSeconds: 2,
    });
    expect(mocks.start).toHaveBeenCalledWith(gatewayConfig.config, 'user-1');
  });

  it('forwards audio chunks with the session user id', async () => {
    const response = await POST(
      makeRequest({ action: 'chunk', sessionId: 's1', seq: 0, audio: 'AAAA' }),
    );
    expect(await response.json()).toEqual({ ok: true, seq: 0, partial: 'hola', finals: [] });
    expect(mocks.chunk).toHaveBeenCalledWith(gatewayConfig.config, 's1', 'user-1', 0, 'AAAA');
  });

  it('finishes and cancels sessions', async () => {
    expect(await (await POST(makeRequest({ action: 'finish', sessionId: 's1' }))).json()).toEqual({
      ok: true,
      finals: ['hola'],
      text: 'hola',
    });
    expect(mocks.finish).toHaveBeenCalledWith(gatewayConfig.config, 's1', 'user-1');
    expect(await (await POST(makeRequest({ action: 'cancel', sessionId: 's1' }))).json()).toEqual({
      ok: true,
    });
    expect(mocks.cancel).toHaveBeenCalledWith(gatewayConfig.config, 's1', 'user-1');
  });

  it('maps finish and cancel gateway errors to safe responses', async () => {
    mocks.finish.mockResolvedValueOnce({ ok: false, code: 'DICTATION_SESSION_NOT_FOUND' });
    mocks.cancel.mockResolvedValueOnce({ ok: false, code: 'DICTATION_SESSION_NOT_FOUND' });

    const finish = await POST(makeRequest({ action: 'finish', sessionId: 's1' }));
    const cancel = await POST(makeRequest({ action: 'cancel', sessionId: 's1' }));

    expect(finish.status).toBe(404);
    expect(await finish.json()).toEqual({ ok: false, code: 'SESSION_NOT_FOUND' });
    expect(cancel.status).toBe(404);
    expect(await cancel.json()).toEqual({ ok: false, code: 'SESSION_NOT_FOUND' });
  });

  it('returns unavailable when the gateway is unconfigured or start is unsupported', async () => {
    mocks.readGatewayConfig.mockReturnValueOnce({ configured: false });
    const unconfigured = await POST(makeRequest({ action: 'start' }));
    expect(unconfigured.status).toBe(503);
    expect(await unconfigured.json()).toEqual({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
    mocks.start.mockResolvedValueOnce({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
    const oldGateway = await POST(makeRequest({ action: 'start' }));
    expect(oldGateway.status).toBe(503);
    expect(await oldGateway.json()).toEqual({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' });
  });

  it.each([
    ['INVALID_REQUEST', 400, 'INVALID_REQUEST'],
    ['DICTATION_SESSION_NOT_FOUND', 404, 'SESSION_NOT_FOUND'],
    ['AUDIO_TOO_LONG', 413, 'AUDIO_TOO_LONG'],
    ['TRANSCRIPTION_UNAVAILABLE', 503, 'LIVE_DICTATION_UNAVAILABLE'],
    ['UNAUTHORIZED', 502, 'UNAUTHORIZED'],
    ['DECRYPT_FAILED', 503, 'LIVE_DICTATION_UNAVAILABLE'],
    ['INVALID_KEY', 503, 'LIVE_DICTATION_UNAVAILABLE'],
    ['PROVIDER_UNAVAILABLE', 503, 'LIVE_DICTATION_UNAVAILABLE'],
    ['LIVE_DICTATION_UNAVAILABLE', 503, 'LIVE_DICTATION_UNAVAILABLE'],
  ])('maps gateway code %s to a sanitized response', async (gatewayCode, status, code) => {
    mocks.chunk.mockResolvedValueOnce({ ok: false, code: gatewayCode, message: 'secret detail' });
    const response = await POST(
      makeRequest({ action: 'chunk', sessionId: 's1', seq: 0, audio: 'AAAA' }),
    );
    expect(response.status).toBe(status);
    expect(await response.clone().json()).toMatchObject({ ok: false, code });
    expect(await response.text()).not.toContain('secret detail');
  });

  it('returns sanitized unexpected errors without logging request data', async () => {
    mocks.getSession.mockRejectedValueOnce(new Error('secret detail'));
    const response = await POST(makeRequest({ action: 'start' }));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('secret detail');
    expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), { area: 'agent.dictation' });
  });
});
