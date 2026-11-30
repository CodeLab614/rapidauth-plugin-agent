import {
  audioTestEnv as env,
  createFallbackDictationFetch,
  createDictationReactMock,
  createFakeAudioCapture,
  flushDictationPromises,
  mountAudioDictation,
} from '../../../testing/live-dictation-test-helpers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioCaptureEnv } from '../../../chat/audio/types';
import type { UseAudioDictationOptions } from './use-audio-dictation';
import { useAudioDictation } from './use-audio-dictation';

vi.mock('react', async () => createDictationReactMock());

// Capture spy shared by the mocked audio device module.
const mocks = vi.hoisted(() => ({ startAudioCapture: vi.fn() }));
vi.mock('../../../chat/audio/start-audio-capture', () => ({
  startAudioCapture: mocks.startAudioCapture,
}));

// Installs the standard fake capture on the hoisted audio spy.
const fakeCapture = (samples: number) =>
  createFakeAudioCapture(samples, (implementation) =>
    mocks.startAudioCapture.mockImplementation(implementation),
  );

// Creates a fetch stub that rejects live dictation and responds to transcription.
const okFetch = createFallbackDictationFetch;

// Waits for pending asynchronous continuations to settle.
const flush = flushDictationPromises;

// Mounts the production hook with the fake React runtime.
function mount(options: UseAudioDictationOptions) {
  return mountAudioDictation(useAudioDictation, options);
}

describe('useAudioDictation live paths', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it('reports unsupported and insecure capture environments', async () => {
    const unsupported = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => null });
    await unsupported.current.start();
    expect(unsupported.current.isSupported).toBe(false);
    expect(unsupported.current.error).toBe('unknown');

    const insecure = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => ({ ...env, isSecureContext: false }),
    });
    await insecure.current.start();
    expect(insecure.current.error).toBe('insecureContext');
    expect(mocks.startAudioCapture).not.toHaveBeenCalled();
  });
  it('maps capture failures and ignores failures from a cancelled capture', async () => {
    mocks.startAudioCapture.mockRejectedValueOnce({ name: 'NotAllowedError' });
    const denied = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env });
    await denied.current.start();
    expect(denied.current.error).toBe('permissionDenied');

    let rejectCapture: ((reason: Error) => void) | undefined;
    mocks.startAudioCapture.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectCapture = reject;
        }),
    );
    const cancelled = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env });
    const starting = cancelled.current.start();
    await flush();
    cancelled.current.cancel();
    rejectCapture?.(new Error('late capture failure'));
    await starting;
    expect(cancelled.current.error).toBeNull();
    expect(cancelled.current.status).toBe('idle');
  });
  it('starts recording from the idle toggle and clears errors on request', async () => {
    fakeCapture(16_000);
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env });

    hook.current.toggle();
    await flush();
    expect(hook.current.status).toBe('recording');
    expect(mocks.startAudioCapture).toHaveBeenCalledOnce();
    hook.current.cancel();
    hook.current.clearError();
    expect(hook.current.error).toBeNull();
  });
  it('preserves recognized live phrases when the gateway finish request fails', async () => {
    fakeCapture(16_000);
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { action: string };
      if (request.action === 'start') {
        return Response.json({ ok: true, sessionId: 'finish-failed', chunkMaxSeconds: 2 });
      }
      if (request.action === 'chunk') {
        return Response.json({ ok: true, finals: ['recognized'], partial: '' });
      }
      if (request.action === 'finish') {
        return Response.json({ ok: false });
      }
      return Response.json({ ok: true });
    });
    const onTranscript = vi.fn();
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env, fetchFn });

    await hook.current.start();
    await hook.current.stop();

    expect(hook.current.error).toBe('liveDictationFailed');
    expect(onTranscript).toHaveBeenCalledWith('recognized');
    expect(hook.current.status).toBe('idle');
  });
  it('reports a live chunk failure without inserting an empty transcript', async () => {
    fakeCapture(16_000);
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { action: string };
      if (request.action === 'start') {
        return Response.json({ ok: true, sessionId: 'chunk-failed', chunkMaxSeconds: 2 });
      }
      return Promise.reject(new Error('offline'));
    });
    const onTranscript = vi.fn();
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env, fetchFn });

    await hook.current.start();
    await vi.advanceTimersByTimeAsync(300);
    await flush();

    expect(hook.current.error).toBe('liveDictationFailed');
    expect(onTranscript).not.toHaveBeenCalled();
    expect(hook.current.status).toBe('idle');
  });
  it('leaves the composer unchanged when a live finish has no recognized words', async () => {
    for (const failed of [true, false]) {
      fakeCapture(16_000);
      const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
        const request = JSON.parse(String(init?.body)) as { action: string };
        if (request.action === 'start') {
          return Response.json({ ok: true, sessionId: 'empty-finish', chunkMaxSeconds: 2 });
        }
        if (request.action === 'finish' && failed) {
          return Response.json({ ok: false });
        }
        if (request.action === 'chunk') {
          return Response.json({ ok: true, finals: [], partial: '' });
        }
        return Response.json({ ok: true, finals: [] });
      });
      const onTranscript = vi.fn();
      const hook = mount({ locale: 'en', onTranscript, getEnv: () => env, fetchFn });

      await hook.current.start();
      await hook.current.stop();

      expect(onTranscript).not.toHaveBeenCalled();
      expect(hook.current.status).toBe('idle');
    }
  });
  it('releases a capture that resolves after the recording was cancelled', async () => {
    let resolveCapture:
      ((capture: { sampleRate: number; release: () => void }) => void) | undefined;
    const release = vi.fn();
    mocks.startAudioCapture.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCapture = resolve;
        }),
    );
    const fetchFn = vi.fn<typeof fetch>();
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });

    const starting = hook.current.start();
    await flush();
    await hook.current.stop();
    hook.current.cancel();
    resolveCapture?.({ sampleRate: 16_000, release });
    await starting;

    expect(release).toHaveBeenCalledOnce();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(hook.current.status).toBe('idle');
  });
  it('throttles frequent microphone level updates while allowing later updates', async () => {
    let onFrame: ((frame: Float32Array) => void) | undefined;
    mocks.startAudioCapture.mockImplementation(async (_env, callback) => {
      onFrame = callback;
      return { sampleRate: 16_000, release: vi.fn() };
    });
    const hook = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
    });

    await hook.current.start();
    await hook.current.start();
    vi.advanceTimersByTime(100);
    onFrame?.(new Float32Array(16_000).fill(0.1));
    onFrame?.(new Float32Array(16_000).fill(0.1));

    expect(mocks.startAudioCapture).toHaveBeenCalledOnce();
    expect(hook.current.level).toBeGreaterThan(0);
    hook.current.cancel();
  });

  it('stops recording when toggled and reports a failed transcription request', async () => {
    fakeCapture(16_000);
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () => Response.json({ ok: false }, { status: 503 }))
      .mockRejectedValueOnce(new Error('offline'));
    const hook = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn,
    });

    await hook.current.start();
    hook.current.toggle();
    await flush();

    expect(hook.current.status).toBe('idle');
    expect(hook.current.error).toBe('transcriptionFailed');
  });

  it('skips silent fallback recordings and maps an unsuccessful transcription response', async () => {
    mocks.startAudioCapture.mockImplementation(
      async (_env: AudioCaptureEnv, onFrame: (frame: Float32Array) => void) => {
        onFrame(new Float32Array(16_000).fill(0.001));
        return { sampleRate: 16_000, release: vi.fn() };
      },
    );
    const silentFetch = okFetch({ text: 'ignored' });
    const silent = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn: silentFetch,
    });
    await silent.current.start();
    await silent.current.stop();
    expect(silent.current.error).toBe('noSpeech');
    expect(silentFetch).toHaveBeenCalledOnce();

    fakeCapture(16_000);
    const failedFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).endsWith('/dictation')) {
        return Response.json({ ok: false }, { status: 503 });
      }
      return Response.json({ code: 'AUDIO_TOO_LONG' }, { status: 413 });
    });
    const failed = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn: failedFetch,
    });
    await failed.current.start();
    await failed.current.stop();
    expect(failed.current.error).toBe('tooLong');

    fakeCapture(16_000);
    const unavailableFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).endsWith('/dictation')
          ? Response.json({ ok: false }, { status: 503 })
          : Response.json({}, { status: 503 }),
      );
    const unavailable = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn: unavailableFetch,
    });
    await unavailable.current.start();
    await unavailable.current.stop();
    expect(unavailable.current.error).toBe('transcriptionUnavailable');
  });

  it('uses global fetch when no replacement is supplied', async () => {
    fakeCapture(16_000);
    const actions: string[] = [];
    const globalFetch = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { action?: string };
      if (body.action) {
        actions.push(body.action);
        return Response.json({ ok: false }, { status: 503 });
      }
      return Response.json({ text: 'global words', engine: 'local' });
    });
    vi.stubGlobal('fetch', globalFetch);
    const onTranscript = vi.fn();
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env });

    await hook.current.start();
    await hook.current.stop();

    expect(onTranscript).toHaveBeenCalledWith('global words');
    expect(hook.current.engine).toBe('local');
    expect(actions).toEqual(['start']);
  });

  it('continues with an empty body when the transcription response JSON is invalid', async () => {
    fakeCapture(16_000);
    const invalidJsonResponse = Response.json({});
    vi.spyOn(invalidJsonResponse, 'json').mockRejectedValue(new Error('invalid json'));
    const fetchFn = createFallbackDictationFetch({});
    vi.mocked(fetchFn).mockImplementation(async (input) =>
      String(input).endsWith('/dictation')
        ? Response.json({ ok: false }, { status: 503 })
        : invalidJsonResponse,
    );
    const onTranscript = vi.fn();
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env, fetchFn });

    await hook.current.start();
    await hook.current.stop();

    expect(onTranscript).not.toHaveBeenCalled();
    expect(hook.current.status).toBe('idle');
  });

  it('stops automatically at the maximum recording duration', async () => {
    fakeCapture(16_000);
    const onTranscript = vi.fn();
    const hook = mount({
      locale: 'en',
      onTranscript,
      getEnv: () => env,
      fetchFn: okFetch({ text: 'timed recording' }),
    });

    await hook.current.start();
    await vi.advanceTimersByTimeAsync(120_000);
    await flush();

    expect(onTranscript).toHaveBeenCalledWith('timed recording');
    expect(hook.current.status).toBe('idle');
  });

  it('records the engine returned by the full transcription route', async () => {
    fakeCapture(16_000);
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).endsWith('/dictation')
          ? Response.json({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' }, { status: 503 })
          : Response.json({ text: 'transcribed', engine: 'google' }),
      );
    const onTranscript = vi.fn();
    const hook = mount({
      locale: 'en',
      onTranscript,
      getEnv: () => env,
      provider: 'openai',
      model: 'whisper-1',
      fetchFn,
    });

    await hook.current.start();
    await hook.current.stop();

    expect(onTranscript).toHaveBeenCalledWith('transcribed');
    expect(hook.current.engine).toBe('google');
    expect(JSON.parse(String(fetchFn.mock.calls[1][1]?.body))).toMatchObject({
      provider: 'openai',
      model: 'whisper-1',
    });
  });

  it('ignores whitespace transcription and an unsupported engine value', async () => {
    fakeCapture(16_000);
    const empty = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn: okFetch({ text: '   ', engine: 'openai' }),
    });
    await empty.current.start();
    await empty.current.stop();
    expect(empty.current.engine).toBeNull();

    fakeCapture(16_000);
    const onTranscript = vi.fn();
    const unsupportedEngine = mount({
      locale: 'en',
      onTranscript,
      getEnv: () => env,
      fetchFn: okFetch({ text: 'heard words', engine: 'unsupported' }),
    });
    await unsupportedEngine.current.start();
    await unsupportedEngine.current.stop();

    expect(onTranscript).toHaveBeenCalledWith('heard words');
    expect(unsupportedEngine.current.engine).toBeNull();
  });

  it('ignores a transcription response after cancellation', async () => {
    fakeCapture(16_000);
    let resolveResponse: ((response: Response) => void) | undefined;
    const fetchFn = vi.fn<typeof fetch>().mockImplementation((input) => {
      if (String(input).endsWith('/dictation')) {
        return Promise.resolve(Response.json({ ok: false }, { status: 503 }));
      }
      return new Promise<Response>((resolve) => {
        resolveResponse = resolve;
      });
    });
    const onTranscript = vi.fn();
    const hook = mount({
      locale: 'en',
      onTranscript,
      getEnv: () => env,
      fetchFn,
    });

    await hook.current.start();
    const stopping = hook.current.stop();
    await flush();
    hook.current.toggle();
    hook.current.cancel();
    resolveResponse?.(Response.json({ text: 'too late' }));
    await stopping;

    expect(onTranscript).not.toHaveBeenCalled();
    expect(hook.current.status).toBe('idle');

    fakeCapture(16_000);
    let rejectResponse: ((reason: Error) => void) | undefined;
    const rejectedFetch = vi.fn<typeof fetch>().mockImplementation((input) => {
      if (String(input).endsWith('/dictation')) {
        return Promise.resolve(Response.json({ ok: false }, { status: 503 }));
      }
      return new Promise<Response>((_resolve, reject) => {
        rejectResponse = reject;
      });
    });
    const rejected = mount({
      locale: 'en',
      onTranscript,
      getEnv: () => env,
      fetchFn: rejectedFetch,
    });
    await rejected.current.start();
    const rejecting = rejected.current.stop();
    await flush();
    rejected.current.cancel();
    rejectResponse?.(new Error('cancelled request'));
    await rejecting;
    expect(rejected.current.error).toBeNull();
  });

  it('cancels a live session that starts after recording was cancelled', async () => {
    const release = vi.fn();
    mocks.startAudioCapture.mockResolvedValue({ sampleRate: 16_000, release });
    let resolveStart: ((response: Response) => void) | undefined;
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { action: string };
      if (request.action === 'start') {
        return new Promise<Response>((resolve) => {
          resolveStart = resolve;
        });
      }
      return Promise.reject(new Error('offline'));
    });
    const hook = mount({
      locale: 'en',
      onTranscript: vi.fn(),
      getEnv: () => env,
      fetchFn,
    });

    const starting = hook.current.start();
    await flush();
    hook.current.cancel();
    resolveStart?.(Response.json({ ok: true, sessionId: 'late-live', chunkMaxSeconds: 2 }));
    await starting;
    await flush();

    expect(release).toHaveBeenCalledOnce();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchFn.mock.calls[1][1]?.body))).toEqual({
      action: 'cancel',
      sessionId: 'late-live',
    });
  });
});
