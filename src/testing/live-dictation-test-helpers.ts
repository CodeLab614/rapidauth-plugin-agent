import { vi } from 'vitest';
import type { AudioCapture, AudioCaptureEnv } from '../chat/audio/types';
import type {
  UseAudioDictationOptions,
  UseAudioDictationResult,
} from '../components/agent-workspace/hooks/use-audio-dictation';
import { mountComponent } from './react-hook-runtime';

// Secure browser environment used by audio capture tests.
export const audioTestEnv: AudioCaptureEnv = {
  isSecureContext: true,
  getUserMedia: vi.fn(),
  createContext: vi.fn(),
  createWorkletNode: vi.fn(),
};

/** Creates a JSON response for a live dictation test action. */
export function jsonDictationResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

/** Waits for queued promise handlers used by dictation tests. */
export async function flushDictationPromises(): Promise<void> {
  for (let index = 0; index < 10; index += 1) {
    await Promise.resolve();
  }
}

/** Creates a fetch stub for the fallback transcription route. */
export function createFallbackDictationFetch(body: unknown, status = 200): typeof fetch {
  return vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith('/dictation')) {
      return jsonDictationResponse({ ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' }, 503);
    }
    return jsonDictationResponse(body, status);
  });
}

/** Mounts the dictation hook with the fake React runtime. */
export function mountAudioDictation(
  hook: (options: UseAudioDictationOptions) => UseAudioDictationResult,
  options: UseAudioDictationOptions,
) {
  return mountComponent(hook, options);
}

/** Creates a fake audio capture that emits one voiced frame. */
export function createFakeAudioCapture(
  samples: number,
  setImplementation: (
    implementation: (
      env: AudioCaptureEnv,
      onFrame: (frame: Float32Array) => void,
    ) => Promise<AudioCapture>,
  ) => void,
): () => void {
  const release = vi.fn();
  setImplementation(async (_env, onFrame) => {
    onFrame(new Float32Array(samples).fill(0.1));
    return { sampleRate: 16_000, release };
  });
  return release;
}

/** Creates the fake React runtime used by the microphone hook in node tests. */
export async function createDictationReactMock() {
  const { reactMock } = await import('./react-hook-runtime');
  return {
    ...reactMock,
    useSyncExternalStore: (
      subscribe: (listener: () => void) => () => void,
      getSnapshot: () => unknown,
      getServerSnapshot: () => unknown,
    ) => {
      subscribe(() => undefined)();
      getServerSnapshot();
      return getSnapshot();
    },
  };
}
