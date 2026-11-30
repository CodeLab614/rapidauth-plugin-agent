import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioCaptureEnv } from './types';
import { useAudioDictation } from '../../components/agent-workspace/hooks/use-audio-dictation';
import type { UseAudioDictationOptions } from '../../components/agent-workspace/hooks/use-audio-dictation';
import { flushPromises, mountComponent } from '../../testing/react-hook-runtime';
import { startLiveDictationSession } from './start-live-dictation-session';

vi.mock('react', async () => {
  const { reactMock } = await import('../../testing/react-hook-runtime');
  return {
    ...reactMock,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  };
});

const mocks = vi.hoisted(() => ({ startAudioCapture: vi.fn() }));
vi.mock('./start-audio-capture', () => ({
  startAudioCapture: mocks.startAudioCapture,
}));

const env: AudioCaptureEnv = {
  isSecureContext: true,
  getUserMedia: vi.fn(),
  createContext: vi.fn(),
  createWorkletNode: vi.fn(),
};

function mount(options: UseAudioDictationOptions) {
  return mountComponent(useAudioDictation, options);
}

const flush = async () => flushPromises();

describe('startLiveDictationSession', () => {
  it('returns validated session details from a successful start response', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ok: true, sessionId: 'session-1', chunkMaxSeconds: 2 }));

    await expect(startLiveDictationSession(fetchFn)).resolves.toEqual({
      sessionId: 'session-1',
      chunkMaxSeconds: 2,
    });
  });

  it('returns null when live mode is unavailable, malformed, or offline', async () => {
    for (const response of [
      Response.json({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' }, { status: 503 }),
      Response.json({ ok: true, sessionId: 'session-1' }),
    ]) {
      await expect(
        startLiveDictationSession(vi.fn<typeof fetch>().mockResolvedValue(response)),
      ).resolves.toBeNull();
    }
    await expect(
      startLiveDictationSession(vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'))),
    ).resolves.toBeNull();
  });
});

const liveFetch = (chunkBodies: unknown[] = []) =>
  vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as { action: string };
    if (request.action === 'start') {
      return Response.json({ ok: true, sessionId: 'live-1', chunkMaxSeconds: 2 });
    }
    if (request.action === 'chunk') {
      return Response.json(chunkBodies.shift() ?? { ok: true, partial: '', finals: [] });
    }
    if (request.action === 'finish') {
      return Response.json({ ok: true, finals: ['final phrase'], text: 'full transcript' });
    }
    return Response.json({ ok: true });
  });

function captureWithFrameEmitter() {
  let emitFrame: (frame: Float32Array) => void = () => undefined;
  const release = vi.fn();
  mocks.startAudioCapture.mockImplementation(
    async (_audioEnv: AudioCaptureEnv, onFrame: (frame: Float32Array) => void) => {
      emitFrame = onFrame;
      onFrame(new Float32Array(16_000).fill(0.1));
      return { sampleRate: 16_000, release };
    },
  );
  return { emitFrame: (frame: Float32Array) => emitFrame(frame), release };
}

describe('useAudioDictation live mode', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => vi.useRealTimers());

  it('starts live dictation and accumulates finals while replacing the partial', async () => {
    const capture = captureWithFrameEmitter();
    const onTranscript = vi.fn();
    const onLiveDraft = vi.fn();
    const fetchFn = liveFetch([
      { ok: true, partial: 'provisional', finals: ['closed'] },
      { ok: true, partial: 'new provisional', finals: ['next'] },
    ]);
    const hook = mount({
      locale: 'en',
      draft: 'Keep this',
      onTranscript,
      onLiveDraft,
      getEnv: () => env,
      fetchFn,
    });

    await hook.current.start();
    expect(hook.current.isLive).toBe(true);
    vi.advanceTimersByTime(300);
    await flush();
    capture.emitFrame(new Float32Array(16_000).fill(0.2));
    vi.advanceTimersByTime(300);
    await flush();
    expect(onLiveDraft).toHaveBeenLastCalledWith('Keep this closed next new provisional');
    await hook.current.stop();
    expect(onTranscript).toHaveBeenCalledWith('closed next final phrase');
    expect(onLiveDraft).toHaveBeenLastCalledWith(null);
    expect(hook.current.status).toBe('idle');
  });

  it('queues audio while a chunk request is in flight', async () => {
    const capture = captureWithFrameEmitter();
    let resolveChunk: (response: Response) => void = () => undefined;
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { action: string };
      if (request.action === 'start') {
        return Response.json({ ok: true, sessionId: 'live-1', chunkMaxSeconds: 2 });
      }
      if (request.action === 'chunk') {
        return new Promise<Response>((resolve) => {
          resolveChunk = resolve;
        });
      }
      return Response.json({ ok: true, finals: [], text: '' });
    });
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });
    await hook.current.start();
    vi.advanceTimersByTime(300);
    await flush();
    capture.emitFrame(new Float32Array(16_000).fill(0.2));
    vi.advanceTimersByTime(900);
    expect(
      fetchFn.mock.calls.filter(([, init]) => JSON.parse(String(init?.body)).action === 'chunk'),
    ).toHaveLength(1);
    resolveChunk(Response.json({ ok: true, partial: 'one', finals: [] }));
    await flush();
    vi.advanceTimersByTime(300);
    await flush();
    expect(
      fetchFn.mock.calls.filter(([, init]) => JSON.parse(String(init?.body)).action === 'chunk'),
    ).toHaveLength(2);
  });

  it('cancels a live session and restores the original draft preview', async () => {
    captureWithFrameEmitter();
    const onLiveDraft = vi.fn();
    const fetchFn = liveFetch();
    const hook = mount({
      locale: 'en',
      draft: 'Original',
      onTranscript: vi.fn(),
      onLiveDraft,
      getEnv: () => env,
      fetchFn,
    });
    await hook.current.start();
    hook.current.cancel();
    await flush();
    expect(onLiveDraft).toHaveBeenLastCalledWith(null);
    expect(
      fetchFn.mock.calls.some(([, init]) => JSON.parse(String(init?.body)).action === 'cancel'),
    ).toBe(true);
    expect(hook.current.status).toBe('idle');
  });

  it('cancels the gateway session when the hook unmounts', async () => {
    captureWithFrameEmitter();
    const fetchFn = liveFetch();
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });
    await hook.current.start();
    hook.unmount();
    await flush();
    expect(
      fetchFn.mock.calls.some(([, init]) => JSON.parse(String(init?.body)).action === 'cancel'),
    ).toBe(true);
  });

  it('cancels a session whose start response arrives after cancellation', async () => {
    const release = vi.fn();
    let resolveStart: (response: Response) => void = () => undefined;
    mocks.startAudioCapture.mockImplementation(
      async (_audioEnv: AudioCaptureEnv, onFrame: (frame: Float32Array) => void) => {
        onFrame(new Float32Array(16_000).fill(0.1));
        return { sampleRate: 16_000, release };
      },
    );
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { action: string };
      if (request.action === 'start') {
        return new Promise<Response>((resolve) => {
          resolveStart = resolve;
        });
      }
      return Response.json({ ok: true });
    });
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });
    const starting = hook.current.start();
    await flush();
    hook.current.cancel();
    resolveStart(Response.json({ ok: true, sessionId: 'late-session', chunkMaxSeconds: 2 }));
    await starting;
    await flush();
    expect(release).toHaveBeenCalledOnce();
    expect(
      fetchFn.mock.calls.some(([, init]) => JSON.parse(String(init?.body)).action === 'cancel'),
    ).toBe(true);
  });

  it('flushes queued audio before finishing a stop during a chunk request', async () => {
    const capture = captureWithFrameEmitter();
    let resolveFirstChunk: (response: Response) => void = () => undefined;
    const onTranscript = vi.fn();
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { action: string; seq?: number };
      if (request.action === 'start') {
        return Response.json({ ok: true, sessionId: 'live-1', chunkMaxSeconds: 2 });
      }
      if (request.action === 'chunk' && request.seq === 0) {
        return new Promise<Response>((resolve) => {
          resolveFirstChunk = resolve;
        });
      }
      if (request.action === 'chunk') {
        return Response.json({ ok: true, partial: 'open', finals: ['second'] });
      }
      return Response.json({ ok: true, finals: ['last'], text: 'second last' });
    });
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env, fetchFn });
    await hook.current.start();
    vi.advanceTimersByTime(300);
    await flush();
    capture.emitFrame(new Float32Array(16_000).fill(0.2));
    const stopping = hook.current.stop();
    resolveFirstChunk(Response.json({ ok: true, partial: '', finals: ['first'] }));
    await stopping;

    const chunks = fetchFn.mock.calls
      .map(([, init]) => JSON.parse(String(init?.body)) as { action: string; seq?: number })
      .filter((request) => request.action === 'chunk');
    expect(chunks.map((request) => request.seq)).toEqual([0, 1]);
    expect(onTranscript).toHaveBeenCalledWith('first second last');
  });

  it('cancels a live session when the recording contains only silence', async () => {
    mocks.startAudioCapture.mockImplementation(
      async (_audioEnv: AudioCaptureEnv, onFrame: (frame: Float32Array) => void) => {
        onFrame(new Float32Array(16_000).fill(0.001));
        return { sampleRate: 16_000, release: vi.fn() };
      },
    );
    const fetchFn = liveFetch();
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });
    await hook.current.start();
    await hook.current.stop();
    await flush();
    expect(hook.current.error).toBe('noSpeech');
    expect(
      fetchFn.mock.calls.some(([, init]) => JSON.parse(String(init?.body)).action === 'cancel'),
    ).toBe(true);
  });

  it.each([
    ['expired session', 'SESSION_NOT_FOUND'],
    ['network failure', 'network'],
    ['audio length limit', 'AUDIO_TOO_LONG'],
  ])('preserves closed phrases after a mid-session %s', async (_label, failure) => {
    const capture = captureWithFrameEmitter();
    const onTranscript = vi.fn();
    let chunkCount = 0;
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { action: string };
      if (request.action === 'start') {
        return Response.json({ ok: true, sessionId: 'live-1', chunkMaxSeconds: 2 });
      }
      if (request.action === 'chunk') {
        chunkCount += 1;
        if (chunkCount === 1) {
          return Response.json({ ok: true, partial: 'open phrase', finals: ['closed phrase'] });
        }
        if (failure === 'network') {
          throw new Error('offline');
        }
        const status = failure === 'AUDIO_TOO_LONG' ? 413 : 404;
        return Response.json({ ok: false, code: failure }, { status });
      }
      return Response.json({ ok: true, finals: [], text: '' });
    });
    const hook = mount({ locale: 'en', onTranscript, getEnv: () => env, fetchFn });
    await hook.current.start();
    vi.advanceTimersByTime(300);
    await flush();
    capture.emitFrame(new Float32Array(16_000).fill(0.1));
    vi.advanceTimersByTime(300);
    await flush();
    expect(hook.current.error).toBe('liveDictationFailed');
    expect(onTranscript).toHaveBeenCalledWith('closed phrase');
    expect(hook.current.status).toBe('idle');
  });

  it('finishes live dictation automatically at the maximum recording time', async () => {
    captureWithFrameEmitter();
    const fetchFn = liveFetch();
    const hook = mount({ locale: 'en', onTranscript: vi.fn(), getEnv: () => env, fetchFn });
    await hook.current.start();
    vi.advanceTimersByTime(120_500);
    await vi.waitFor(() => expect(hook.current.status).toBe('idle'));
    expect(
      fetchFn.mock.calls.some(([, init]) => JSON.parse(String(init?.body)).action === 'finish'),
    ).toBe(true);
  });
});
