import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionLike,
  SpeechRecognitionResultEventLike,
} from '../../../chat/voice-recognition';
import {
  useVoiceDictation,
  type UseVoiceDictationOptions,
  type UseVoiceDictationResult,
} from './use-voice-dictation';

// Minimal hook harness state so the React hook runs cleanly in Vitest's Node environment.
const hookHarness = vi.hoisted(() => ({
  states: [] as unknown[],
  stateIndex: 0,
  refs: [] as { current: unknown }[],
  refIndex: 0,
  effects: [] as (() => void | (() => void))[],
  cleanups: [] as (() => void)[],
  syncCalls: [] as {
    subscribe: (onStoreChange: () => void) => () => void;
    getSnapshot: () => boolean;
    getServerSnapshot?: () => boolean;
  }[],
}));

vi.mock(import('react'), async (importOriginal) => {
  const actual = await importOriginal();

  const useStateMock = (<T>(initial?: T | (() => T)) => {
    const index = hookHarness.stateIndex;
    hookHarness.stateIndex += 1;

    if (!(index in hookHarness.states)) {
      hookHarness.states[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
    }

    const setState = (next: T | ((previous: T) => T)) => {
      const previous = hookHarness.states[index] as T;
      hookHarness.states[index] =
        typeof next === 'function' ? (next as (value: T) => T)(previous) : next;
    };

    return [hookHarness.states[index] as T, setState] as const;
  }) as typeof actual.useState;

  const useRefMock = (<T>(initial?: T) => {
    const index = hookHarness.refIndex;
    hookHarness.refIndex += 1;

    if (!(index in hookHarness.refs)) {
      hookHarness.refs[index] = { current: initial };
    }

    return hookHarness.refs[index] as { current: T };
  }) as typeof actual.useRef;

  const useCallbackMock = (<T extends (...args: never[]) => unknown>(callback: T) =>
    callback) as unknown as typeof actual.useCallback;

  const useEffectMock = ((effect: () => void | (() => void)) => {
    hookHarness.effects.push(effect);
  }) as typeof actual.useEffect;

  const useSyncExternalStoreMock = ((
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => boolean,
    getServerSnapshot?: () => boolean,
  ) => {
    hookHarness.syncCalls.push({ subscribe, getSnapshot, getServerSnapshot });
    return getSnapshot();
  }) as unknown as typeof actual.useSyncExternalStore;

  return {
    ...actual,
    useState: useStateMock,
    useRef: useRefMock,
    useCallback: useCallbackMock,
    useEffect: useEffectMock,
    useSyncExternalStore: useSyncExternalStoreMock,
  };
});

// Controllable SpeechRecognition fake used across dictation lifecycle tests.
class FakeSpeechRecognition implements SpeechRecognitionLike {
  static instances: FakeSpeechRecognition[] = [];

  lang = '';

  continuous = false;

  interimResults = false;

  onstart: (() => void) | null = null;

  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null = null;

  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;

  onend: (() => void) | null = null;

  start = vi.fn();

  stop = vi.fn();

  abort = vi.fn();

  constructor() {
    FakeSpeechRecognition.instances.push(this);
  }
}

/** Resets the React hook harness between test cases. */
function resetHarness(): void {
  hookHarness.states = [];
  hookHarness.stateIndex = 0;
  hookHarness.refs = [];
  hookHarness.refIndex = 0;
  hookHarness.effects = [];
  hookHarness.cleanups = [];
  hookHarness.syncCalls = [];
  FakeSpeechRecognition.instances = [];
}

/** Component-shaped wrapper so React Hook ESLint rules validate the hook call. */
function VoiceDictationHarness(options: UseVoiceDictationOptions): UseVoiceDictationResult {
  return useVoiceDictation(options);
}

/** Runs the hook once in the lightweight harness and flushes queued effects. */
function runVoiceDictation(options: UseVoiceDictationOptions): UseVoiceDictationResult {
  hookHarness.stateIndex = 0;
  hookHarness.refIndex = 0;
  hookHarness.effects = [];

  const result = VoiceDictationHarness(options);

  for (const effect of hookHarness.effects) {
    const cleanup = effect();

    if (typeof cleanup === 'function') {
      hookHarness.cleanups.push(cleanup);
    }
  }

  return result;
}

/** Runs all registered effect cleanups to simulate component unmount. */
function unmountHook(): void {
  for (const cleanup of hookHarness.cleanups) {
    cleanup();
  }

  hookHarness.cleanups = [];
}

describe('useVoiceDictation', () => {
  beforeEach(() => {
    resetHarness();
  });

  it('reports unsupported browsers safely and exposes distinct server and client snapshots', () => {
    const onFinalTranscript = vi.fn();
    const initial = runVoiceDictation({
      locale: 'en',
      onFinalTranscript,
      recognitionTarget: {},
    });

    expect(initial.isSupported).toBe(false);
    expect(initial.isListening).toBe(false);
    expect(initial.interimTranscript).toBe('');
    expect(initial.error).toBeNull();

    const syncCall = hookHarness.syncCalls[0];
    expect(syncCall.subscribe(() => undefined)()).toBeUndefined();
    expect(syncCall.getSnapshot()).toBe(false);
    expect(syncCall.getServerSnapshot?.()).toBe(false);

    initial.start();
    const afterStart = runVoiceDictation({
      locale: 'en',
      onFinalTranscript,
      recognitionTarget: {},
    });
    expect(afterStart.error).toBe('unsupported');

    afterStart.clearError();
    const afterClear = runVoiceDictation({
      locale: 'en',
      onFinalTranscript,
      recognitionTarget: {},
    });
    expect(afterClear.error).toBeNull();
  });

  it('starts recognition, streams interim and final transcripts, and ignores duplicate starts', () => {
    const firstCallback = vi.fn();
    const secondCallback = vi.fn();
    const target = { webkitSpeechRecognition: FakeSpeechRecognition };

    const hook = runVoiceDictation({
      locale: 'es',
      onFinalTranscript: firstCallback,
      recognitionTarget: target,
    });

    expect(hook.isSupported).toBe(true);

    hook.start();
    expect(FakeSpeechRecognition.instances).toHaveLength(1);

    const instance = FakeSpeechRecognition.instances[0];
    expect(instance.continuous).toBe(true);
    expect(instance.interimResults).toBe(true);
    expect(instance.lang).toBe('es-ES');
    expect(instance.start).toHaveBeenCalledOnce();

    // Starting again while an instance is active should be a no-op.
    hook.start();
    expect(FakeSpeechRecognition.instances).toHaveLength(1);

    instance.onstart?.();
    let state = runVoiceDictation({
      locale: 'es',
      onFinalTranscript: secondCallback,
      recognitionTarget: target,
    });
    expect(state.isListening).toBe(true);
    expect(state.error).toBeNull();

    // Interim-only event updates interimTranscript without invoking onFinalTranscript.
    instance.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: false, length: 1, 0: { transcript: 'Listar usuarios' } },
      },
    });
    state = runVoiceDictation({
      locale: 'es',
      onFinalTranscript: secondCallback,
      recognitionTarget: target,
    });
    expect(state.interimTranscript).toBe('Listar usuarios');
    expect(firstCallback).not.toHaveBeenCalled();
    expect(secondCallback).not.toHaveBeenCalled();

    // Final event calls the latest callback stored in the ref.
    instance.onresult?.({
      resultIndex: 0,
      results: {
        length: 2,
        0: { isFinal: true, length: 1, 0: { transcript: 'Listar usuarios' } },
        1: { isFinal: false, length: 1, 0: { transcript: 'activos' } },
      },
    });
    state = runVoiceDictation({
      locale: 'es',
      onFinalTranscript: secondCallback,
      recognitionTarget: target,
    });
    expect(secondCallback).toHaveBeenCalledWith('Listar usuarios');
    expect(state.interimTranscript).toBe('activos');

    // Ending resets listening and interim state.
    instance.onend?.();
    state = runVoiceDictation({
      locale: 'es',
      onFinalTranscript: secondCallback,
      recognitionTarget: target,
    });
    expect(state.isListening).toBe(false);
    expect(state.interimTranscript).toBe('');
  });

  it('ignores aborted errors and maps actionable speech errors', () => {
    const target = { SpeechRecognition: FakeSpeechRecognition };
    const hook = runVoiceDictation({
      locale: 'en',
      onFinalTranscript: vi.fn(),
      recognitionTarget: target,
    });

    hook.start();
    const instance = FakeSpeechRecognition.instances[0];
    instance.onstart?.();

    instance.onerror?.({ error: 'aborted' });
    let state = runVoiceDictation({
      locale: 'en',
      onFinalTranscript: vi.fn(),
      recognitionTarget: target,
    });
    expect(state.isListening).toBe(true);
    expect(state.error).toBeNull();

    instance.onerror?.({ error: 'not-allowed' });
    state = runVoiceDictation({
      locale: 'en',
      onFinalTranscript: vi.fn(),
      recognitionTarget: target,
    });
    expect(state.isListening).toBe(false);
    expect(state.interimTranscript).toBe('');
    expect(state.error).toBe('permissionDenied');
  });

  it('handles synchronous start() failures and safe stop()/toggle() transitions', () => {
    const target = { SpeechRecognition: FakeSpeechRecognition };
    const options: UseVoiceDictationOptions = {
      locale: 'en',
      onFinalTranscript: vi.fn(),
      recognitionTarget: target,
    };

    // Stop when idle is a safe no-op.
    let state = runVoiceDictation(options);
    state.stop();

    // Synchronous start() failure sets error to unknown.
    const throwingTarget = {
      SpeechRecognition: class extends FakeSpeechRecognition {
        override start = vi.fn(() => {
          throw new Error('already started');
        });
      },
    };
    const throwingHook = runVoiceDictation({
      ...options,
      recognitionTarget: throwingTarget,
    });
    throwingHook.start();
    const afterThrow = runVoiceDictation({
      ...options,
      recognitionTarget: throwingTarget,
    });
    expect(afterThrow.error).toBe('unknown');
    expect(afterThrow.isListening).toBe(false);

    // Toggle starts when idle and stops when listening (even if stop() throws).
    resetHarness();
    state = runVoiceDictation(options);
    state.toggle();
    const instance = FakeSpeechRecognition.instances[0];
    instance.stop.mockImplementationOnce(() => {
      throw new Error('already stopped');
    });
    instance.onstart?.();

    state = runVoiceDictation(options);
    expect(state.isListening).toBe(true);
    state.toggle();

    state = runVoiceDictation(options);
    expect(state.isListening).toBe(false);
    expect(instance.stop).toHaveBeenCalledOnce();

    // A stale instance's onend does not clobber a newly started instance.
    state.start();
    const secondInstance = FakeSpeechRecognition.instances[1];
    instance.onend?.();
    secondInstance.onstart?.();
    state = runVoiceDictation(options);
    expect(state.isListening).toBe(true);
  });

  it('cleans up active recognition on unmount with abort() and stop() fallback', () => {
    const target = { SpeechRecognition: FakeSpeechRecognition };
    const options: UseVoiceDictationOptions = {
      locale: 'en',
      onFinalTranscript: vi.fn(),
      recognitionTarget: target,
    };

    // Unmounting while idle does nothing.
    runVoiceDictation(options);
    unmountHook();

    // Unmounting while active detaches handlers and calls abort().
    resetHarness();
    let hook = runVoiceDictation(options);
    hook.start();
    const first = FakeSpeechRecognition.instances[0];
    unmountHook();
    expect(first.onstart).toBeNull();
    expect(first.onresult).toBeNull();
    expect(first.onerror).toBeNull();
    expect(first.onend).toBeNull();
    expect(first.abort).toHaveBeenCalledOnce();

    // If abort() throws, falls back to stop(), and swallows stop() errors too.
    resetHarness();
    hook = runVoiceDictation(options);
    hook.start();
    const second = FakeSpeechRecognition.instances[0];
    second.abort.mockImplementationOnce(() => {
      throw new Error('abort failed');
    });
    second.stop.mockImplementationOnce(() => {
      throw new Error('stop failed');
    });
    expect(() => unmountHook()).not.toThrow();
    expect(second.abort).toHaveBeenCalledOnce();
    expect(second.stop).toHaveBeenCalledOnce();
  });
});
