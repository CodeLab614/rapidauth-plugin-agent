import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioCaptureEnv } from '../../../chat/audio/types';
import { useAudioDictation } from './use-audio-dictation';
import type { UseAudioDictationOptions } from './use-audio-dictation';
import { flushPromises, mountComponent } from '../../../testing/react-hook-runtime';

vi.mock('react', async () => {
  const { reactMock } = await import('../../../testing/react-hook-runtime');
  return {
    ...reactMock,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  };
});

/** Mounts the hook with the shared fake React runtime. */
function mount(options: UseAudioDictationOptions) {
  return mountComponent(useAudioDictation, options);
}

const mocks = vi.hoisted(() => ({ startAudioCapture: vi.fn() }));
vi.mock('../../../chat/audio/start-audio-capture', () => ({
  startAudioCapture: mocks.startAudioCapture,
}));

const env: AudioCaptureEnv = {
  isSecureContext: true,
  getUserMedia: vi.fn(),
  createContext: vi.fn(),
  createWorkletNode: vi.fn(),
};

/** Starts a fake capture at 16 kHz and returns its frame callback and release spy. */
function fakeCapture(samples: number) {
  const release = vi.fn();
  mocks.startAudioCapture.mockImplementation(
    async (_env: AudioCaptureEnv, onFrame: (frame: Float32Array) => void) => {
      onFrame(new Float32Array(samples).fill(0.1));
      return { sampleRate: 16_000, release };
    },
  );
  return release;
}

/** Waits for pending microtasks to settle. */
const flush = async () => {
  await flushPromises();
};

describe('useAudioDictation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const okFetch = (body: unknown, status = 200) =>
    vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).endsWith('/dictation')) {
        return Response.json({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' }, { status: 503 });
      }
      return new Response(JSON.stringify(body), { status });
    });

  it('reports support and unsupported environments', () => {
    expect(
      mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env }).current.isSupported,
    ).toBe(true);
    const none = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => null });
    expect(none.current.isSupported).toBe(false);
    void none.current.start();
    expect(none.current.error).toBe('unknown');
  });

  it('reports insecure contexts', async () => {
    const hook = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => ({ ...env, isSecureContext: false }),
    });
    await hook.current.start();
    expect(hook.current.error).toBe('insecureContext');
    hook.current.clearError();
    expect(hook.current.error).toBeNull();
  });

  it('maps microphone permission errors and returns to idle', async () => {
    mocks.startAudioCapture.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env });
    await hook.current.start();
    expect(hook.current.error).toBe('permissionDenied');
    expect(hook.current.status).toBe('idle');
  });

  it('records, transcribes on stop and delivers the text', async () => {
    const release = fakeCapture(16_000);
    const onTranscript = vi.fn();
    const fetchFn = okFetch({ text: ' hola mundo ' });
    const hook = mount({ locale: 'es', onTranscript, getEnv: () => env, fetchFn });

    await hook.current.start();
    expect(hook.current.status).toBe('recording');
    await hook.current.start();
    expect(mocks.startAudioCapture).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(3000);
    expect(hook.current.elapsedSeconds).toBe(3);

    hook.current.toggle();
    await flush();

    expect(release).toHaveBeenCalled();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const body = JSON.parse(String(fetchFn.mock.calls[1][1]?.body)) as {
      audio: string;
      sampleRate: number;
    };
    expect(body.sampleRate).toBe(16_000);
    expect(body.audio.length).toBeGreaterThan(0);
    expect(onTranscript).toHaveBeenCalledWith('hola mundo');
    expect(hook.current.status).toBe('idle');
  });

  it('falls back to full-recording transcription when live dictation is unavailable', async () => {
    fakeCapture(16_000);
    const fetchFn = okFetch({ text: 'fallback transcript' });
    const onTranscript = vi.fn();
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env, fetchFn });
    await hook.current.start();
    expect(hook.current.isLive).toBe(false);
    await hook.current.stop();
    expect(onTranscript).toHaveBeenCalledWith('fallback transcript');
    expect(fetchFn.mock.calls.map(([url]) => String(url))).toEqual([
      '/api/extensions/agent/dictation',
      '/api/extensions/agent/transcribe',
    ]);
  });

  it('sends the chat selection and exposes the engine that transcribed', async () => {
    fakeCapture(16_000);
    const fetchFn = okFetch({ text: 'hi', engine: 'openai' });
    const hook = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn,
      provider: 'openai',
      model: 'gpt-x',
    });
    expect(hook.current.engine).toBeNull();
    await hook.current.start();
    await hook.current.stop();
    expect(JSON.parse(String(fetchFn.mock.calls[1][1]?.body))).toMatchObject({
      provider: 'openai',
      model: 'gpt-x',
    });
    expect(hook.current.engine).toBe('openai');

    const noProvider = okFetch({ text: 'hi', engine: 'local' });
    const second = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn: noProvider,
      provider: '',
      model: 'ignored',
    });
    await second.current.start();
    await second.current.stop();
    const sent = JSON.parse(String(noProvider.mock.calls[1][1]?.body)) as object;
    expect(sent).not.toHaveProperty('provider');
    expect(sent).not.toHaveProperty('model');
    expect(second.current.engine).toBe('local');
  });

  it('uses the global fetch and ignores empty transcripts', async () => {
    fakeCapture(16_000);
    const onTranscript = vi.fn();
    const globalFetch = okFetch({ text: '   ' });
    vi.stubGlobal('fetch', globalFetch);
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env });
    await hook.current.start();
    await hook.current.stop();
    expect(globalFetch).toHaveBeenCalled();
    expect(onTranscript).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('skips transcription and reports no speech for short recordings', async () => {
    fakeCapture(100);
    const fetchFn = okFetch({ text: 'x' });
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });
    await hook.current.start();
    await hook.current.stop();
    expect(fetchFn.mock.calls.map(([url]) => String(url))).toEqual([
      '/api/extensions/agent/dictation',
    ]);
    expect(hook.current.error).toBe('noSpeech');
    expect(hook.current.status).toBe('idle');
  });

  it('skips transcription for silent recordings', async () => {
    mocks.startAudioCapture.mockImplementation(
      async (_env: AudioCaptureEnv, onFrame: (frame: Float32Array) => void) => {
        onFrame(new Float32Array(16_000).fill(0.001));
        return { sampleRate: 16_000, release: vi.fn() };
      },
    );
    const fetchFn = okFetch({ text: 'you you' });
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });
    await hook.current.start();
    await hook.current.stop();
    expect(fetchFn.mock.calls.map(([url]) => String(url))).toEqual([
      '/api/extensions/agent/dictation',
    ]);
    expect(hook.current.error).toBe('noSpeech');
  });

  it.each([
    [413, { code: 'AUDIO_TOO_LONG' }, 'tooLong'],
    [503, { code: 'TRANSCRIPTION_UNAVAILABLE' }, 'transcriptionUnavailable'],
    [502, {}, 'transcriptionFailed'],
  ])('maps a %i response to %s', async (status, body, code) => {
    fakeCapture(16_000);
    const hook = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn: okFetch(body, status),
    });
    await hook.current.start();
    await hook.current.stop();
    expect(hook.current.error).toBe(code);
    expect(hook.current.status).toBe('idle');
  });

  it('reports network failures and unparsable responses', async () => {
    fakeCapture(16_000);
    const hook = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn: vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')),
    });
    await hook.current.start();
    await hook.current.stop();
    expect(hook.current.error).toBe('transcriptionFailed');

    const bad = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn: vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>', { status: 200 })),
    });
    await bad.current.start();
    await bad.current.stop();
    expect(bad.current.error).toBeNull();
  });

  it('auto-stops at 120 seconds', async () => {
    fakeCapture(16_000);
    const fetchFn = okFetch({ text: 'ok' });
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });
    await hook.current.start();
    vi.advanceTimersByTime(120_500);
    await vi.waitFor(() => expect(hook.current.status).toBe('idle'));
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('cancel releases the microphone and aborts the request', async () => {
    const release = fakeCapture(16_000);
    let signal: AbortSignal | null | undefined;
    const fetchFn = vi.fn<typeof fetch>().mockImplementation((url, init) => {
      if (String(url).endsWith('/dictation')) {
        return Promise.resolve(Response.json({ ok: false }, { status: 503 }));
      }
      return new Promise((_resolve, reject) => {
        signal = init?.signal;
        signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    });
    const onTranscript = vi.fn();
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env, fetchFn });
    await hook.current.start();
    const pending = hook.current.stop();
    await flush();
    expect(hook.current.status).toBe('transcribing');
    hook.current.cancel();
    await pending;
    expect(signal?.aborted).toBe(true);
    expect(release).toHaveBeenCalled();
    expect(hook.current.status).toBe('idle');
    expect(hook.current.error).toBeNull();
  });

  it('releases a capture that resolves after cancel and on unmount', async () => {
    const release = vi.fn();
    let resolveCapture: (value: unknown) => void = () => undefined;
    mocks.startAudioCapture.mockReturnValue(
      new Promise((resolve) => {
        resolveCapture = resolve;
      }),
    );
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env });
    const starting = hook.current.start();
    hook.current.cancel();
    resolveCapture({ sampleRate: 16_000, release });
    await starting;
    expect(release).toHaveBeenCalled();

    const late = vi.fn();
    mocks.startAudioCapture.mockRejectedValueOnce(new DOMException('x', 'NotFoundError'));
    const second = mount({ locale: 'en', onTranscript: late, getEnv: () => env });
    const secondStart = second.current.start();
    second.current.cancel();
    await secondStart;
    expect(second.current.error).toBeNull();

    const releaseThird = fakeCapture(16_000);
    const third = mount({ locale: 'en', onTranscript: late, getEnv: () => env });
    await third.current.start();
    third.unmount();
    expect(releaseThird).toHaveBeenCalled();
  });

  it('ignores toggle and stop while idle or transcribing', async () => {
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env });
    await hook.current.stop();
    expect(hook.current.status).toBe('idle');
  });
});
