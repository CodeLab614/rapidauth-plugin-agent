import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './transcribe';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestLocale: vi.fn(),
  reportError: vi.fn(),
  readGatewayConfig: vi.fn(),
  transcribeAudioWithGateway: vi.fn(),
  findUser: vi.fn(),
  findManyKeys: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: mocks.getRequestLocale }));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUser },
    agentProviderKey: { findMany: mocks.findManyKeys },
  },
}));
vi.mock('../gateway/config', () => ({ readGatewayConfig: mocks.readGatewayConfig }));
vi.mock('../gateway/client', () => ({
  transcribeAudioWithGateway: mocks.transcribeAudioWithGateway,
}));

const gatewayConfig = { configured: true as const, config: { baseUrl: 'https://g.example.com' } };

/** Builds a POST request with a JSON (or raw string) body. */
function makeRequest(body: unknown): Request {
  return new Request('https://app.example.com/api/extensions/agent/transcribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('api/transcribe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
    mocks.getRequestLocale.mockResolvedValue('es');
    mocks.findUser.mockResolvedValue({ status: 'active' });
    mocks.readGatewayConfig.mockReturnValue(gatewayConfig);
    mocks.findManyKeys.mockResolvedValue([]);
  });

  it('transcribes audio without forcing the UI language so the gateway detects the spoken one', async () => {
    mocks.transcribeAudioWithGateway.mockResolvedValue({ ok: true, text: 'hola', engine: 'local' });

    const response = await POST(makeRequest({ audio: 'AAAA', sampleRate: 16000 }));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ text: 'hola', engine: 'local' });
    expect(mocks.transcribeAudioWithGateway).toHaveBeenCalledWith(gatewayConfig.config, {
      audio: 'AAAA',
      sampleRate: 16000,
    });
  });

  it('uses the requested audio-capable provider key and model', async () => {
    mocks.findManyKeys.mockResolvedValue([
      { provider: 'openai', encryptedKey: 'C-OPENAI', defaultModel: 'gpt-default' },
      { provider: 'google', encryptedKey: 'C-GOOGLE', defaultModel: 'gem-default' },
    ]);
    mocks.transcribeAudioWithGateway.mockResolvedValue({ ok: true, text: 'x', engine: 'google' });

    const response = await POST(
      makeRequest({ audio: 'AAAA', sampleRate: 16000, provider: 'google', model: 'gem-chosen' }),
    );

    expect(await response.json()).toEqual({ text: 'x', engine: 'google' });
    expect(mocks.transcribeAudioWithGateway.mock.calls[0][1]).toMatchObject({
      provider: 'google',
      encryptedKey: 'C-GOOGLE',
      model: 'gem-chosen',
    });
  });

  it('falls back to the first saved audio-capable key, ignoring Anthropic and unknown providers', async () => {
    mocks.findManyKeys.mockResolvedValue([
      { provider: 'anthropic', encryptedKey: 'C-A', defaultModel: 'claude' },
      { provider: 'weird', encryptedKey: 'C-W', defaultModel: 'w' },
      { provider: 'openrouter', encryptedKey: 'C-OR', defaultModel: 'or-default' },
    ]);
    mocks.transcribeAudioWithGateway.mockResolvedValue({
      ok: true,
      text: 'x',
      engine: 'openrouter',
    });

    await POST(makeRequest({ audio: 'AAAA', sampleRate: 16000, provider: 'anthropic' }));

    expect(mocks.transcribeAudioWithGateway.mock.calls[0][1]).toEqual({
      audio: 'AAAA',
      sampleRate: 16000,
      provider: 'openrouter',
      encryptedKey: 'C-OR',
      model: 'or-default',
    });
  });

  it('sends no provider when the user has no audio-capable key', async () => {
    mocks.findManyKeys.mockResolvedValue([
      { provider: 'anthropic', encryptedKey: 'C-A', defaultModel: 'claude' },
    ]);
    mocks.transcribeAudioWithGateway.mockResolvedValue({ ok: true, text: 'x', engine: 'local' });

    await POST(makeRequest({ audio: 'AAAA', sampleRate: 16000 }));

    expect(mocks.transcribeAudioWithGateway.mock.calls[0][1]).not.toHaveProperty('encryptedKey');
  });

  it('omits an empty saved model when using a provider key', async () => {
    mocks.findManyKeys.mockResolvedValue([
      { provider: 'openai', encryptedKey: 'C-OPENAI', defaultModel: '' },
    ]);
    mocks.transcribeAudioWithGateway.mockResolvedValue({ ok: true, text: 'x', engine: 'openai' });

    await POST(makeRequest({ audio: 'AAAA', sampleRate: 16000 }));

    expect(mocks.transcribeAudioWithGateway.mock.calls[0][1]).toEqual({
      audio: 'AAAA',
      sampleRate: 16000,
      provider: 'openai',
      encryptedKey: 'C-OPENAI',
    });
  });

  it('rejects unauthenticated and inactive users', async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    expect((await POST(makeRequest({}))).status).toBe(401);

    mocks.findUser.mockResolvedValueOnce({ status: 'banned' });
    expect((await POST(makeRequest({}))).status).toBe(403);
    expect(mocks.transcribeAudioWithGateway).not.toHaveBeenCalled();
  });

  it('rejects invalid bodies', async () => {
    for (const body of [
      'not json',
      { audio: 'AAAA', sampleRate: 44100 },
      { audio: 'AAAA', sampleRate: 16000, extra: 1 },
      { audio: '', sampleRate: 16000 },
      { audio: 'not base64!', sampleRate: 16000 },
    ]) {
      expect((await POST(makeRequest(body))).status).toBe(400);
    }
  });

  it('rejects audio longer than 120 seconds before calling the gateway', async () => {
    const response = await POST(makeRequest({ audio: 'A'.repeat(5_120_004), sampleRate: 16000 }));
    expect(response.status).toBe(413);
    expect(((await response.json()) as { code: string }).code).toBe('AUDIO_TOO_LONG');
    expect(mocks.transcribeAudioWithGateway).not.toHaveBeenCalled();
  });

  it('answers 503 when the gateway is not configured', async () => {
    mocks.readGatewayConfig.mockReturnValue({ configured: false });
    expect((await POST(makeRequest({ audio: 'AAAA', sampleRate: 16000 }))).status).toBe(503);
  });

  it.each([
    ['INVALID_REQUEST', 400],
    ['AUDIO_TOO_LONG', 413],
    ['TRANSCRIPTION_UNAVAILABLE', 503],
    ['UNAUTHORIZED', 502],
    ['GATEWAY_UNREACHABLE', 502],
    ['DECRYPT_FAILED', 502],
  ])('maps gateway error %s to status %i', async (code, status) => {
    mocks.transcribeAudioWithGateway.mockResolvedValue({ ok: false, code });
    const response = await POST(makeRequest({ audio: 'AAAA', sampleRate: 16000 }));
    expect(response.status).toBe(status);
    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe(code);
    expect(body.error.length).toBeGreaterThan(0);
  });

  it('reports unexpected failures', async () => {
    mocks.getSession.mockRejectedValue(new Error('boom'));
    const response = await POST(makeRequest({}));
    expect(response.status).toBe(500);
    expect(mocks.reportError).toHaveBeenCalled();
  });
});
