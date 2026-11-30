import { describe, expect, it, vi } from 'vitest';
import type { MicrophoneProbeEnv } from '../../../chat/audio/types';
import { useMicrophoneAvailability } from './use-microphone-availability';

// Minimal hook runtime so the hook runs in the node test environment.
const rt = vi.hoisted(() => ({
  slots: [] as unknown[],
  index: 0,
  pending: [] as (() => void)[],
  cleanups: [] as (undefined | (() => void))[],
  rerender: (): void => undefined,
}));

vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const i = rt.index;
    rt.index += 1;
    if (!(i in rt.slots)) {
      rt.slots[i] = initial;
    }
    return [
      rt.slots[i],
      (value: unknown) => {
        rt.slots[i] = value;
        rt.rerender();
      },
    ];
  },
  useCallback: (fn: unknown) => {
    rt.index += 1;
    return fn;
  },
  useEffect: (effect: () => undefined | (() => void), deps: unknown[]) => {
    const i = rt.index;
    rt.index += 1;
    const prev = rt.slots[i] as { deps: unknown[] } | undefined;
    if (prev && prev.deps.every((d, n) => Object.is(d, deps[n]))) {
      return;
    }
    rt.slots[i] = { deps };
    rt.pending.push(() => {
      rt.cleanups[i]?.();
      rt.cleanups[i] = effect();
    });
  },
}));

/** Mounts the hook against the fake runtime and exposes its latest result. */
function mount(getEnv?: () => MicrophoneProbeEnv | null) {
  rt.slots = [];
  rt.cleanups = [];
  rt.pending = [];
  let result = undefined as unknown as ReturnType<typeof useMicrophoneAvailability>;
  const render = () => {
    rt.index = 0;
    // eslint-disable-next-line react-hooks/rules-of-hooks
    result = useMicrophoneAvailability(getEnv ? { getEnv } : undefined);
    rt.pending.splice(0).forEach((run) => run());
  };
  rt.rerender = render;
  render();
  return {
    get current() {
      return result;
    },
    unmount: () => rt.cleanups.forEach((cleanup) => cleanup?.()),
  };
}

/** Waits for pending microtasks to settle. */
const flush = async () => {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
};

/** Builds a probe environment of a healthy browser with overrides. */
function env(overrides: Partial<MicrophoneProbeEnv> = {}): MicrophoneProbeEnv {
  return {
    isSecureContext: true,
    hasAudioContext: true,
    hasGetUserMedia: true,
    enumerateDevices: vi.fn().mockResolvedValue([{ kind: 'audioinput' }]),
    queryPermission: null,
    onDeviceChange: null,
    ...overrides,
  };
}

/** Builds a fake PermissionStatus that records its listeners. */
function permission(state: string) {
  const listeners: (() => void)[] = [];
  return {
    state,
    listeners,
    addEventListener: vi.fn((_: string, fn: () => void) => listeners.push(fn)),
    removeEventListener: vi.fn(),
  };
}

describe('useMicrophoneAvailability', () => {
  it('stays checking without an environment (server) and can be marked unavailable', async () => {
    const hook = mount(() => null);
    await flush();
    expect(hook.current).toMatchObject({ status: 'checking', reason: null });
    hook.current.markUnavailable('noMicrophone');
    expect(hook.current).toMatchObject({ status: 'unavailable', reason: 'noMicrophone' });
  });

  it('is available with an audio input', async () => {
    const hook = mount(() => env());
    expect(hook.current.status).toBe('checking');
    await flush();
    expect(hook.current).toMatchObject({ status: 'available', reason: null });
  });

  it('reports insecure contexts before unsupported browsers', async () => {
    const hook = mount(() => env({ isSecureContext: false, hasGetUserMedia: false }));
    await flush();
    expect(hook.current.reason).toBe('insecureContext');
  });

  it.each([{ hasGetUserMedia: false }, { hasAudioContext: false }])(
    'reports unsupported for %o',
    async (overrides) => {
      const hook = mount(() => env(overrides));
      await flush();
      expect(hook.current).toMatchObject({ status: 'unavailable', reason: 'unsupported' });
    },
  );

  it('reports no microphone when there is no audio input', async () => {
    const hook = mount(() =>
      env({ enumerateDevices: vi.fn().mockResolvedValue([{ kind: 'videoinput' }]) }),
    );
    await flush();
    expect(hook.current.reason).toBe('noMicrophone');
  });

  it('stays available when devices cannot be listed or the API is missing', async () => {
    const failing = mount(() =>
      env({ enumerateDevices: vi.fn().mockRejectedValue(new Error('x')) }),
    );
    await flush();
    expect(failing.current.status).toBe('available');

    const missing = mount(() => env({ enumerateDevices: null }));
    await flush();
    expect(missing.current.status).toBe('available');
  });

  it('reports a blocked permission and re-checks when it changes', async () => {
    const status = permission('denied');
    const hook = mount(() => env({ queryPermission: vi.fn().mockResolvedValue(status) }));
    await flush();
    expect(hook.current).toMatchObject({ status: 'unavailable', reason: 'permissionDenied' });

    status.state = 'granted';
    status.listeners[0]();
    await flush();
    expect(hook.current.status).toBe('available');

    hook.unmount();
    expect(status.removeEventListener).toHaveBeenCalledWith('change', status.listeners[0]);
  });

  it('ignores a failing permission query', async () => {
    const hook = mount(() => env({ queryPermission: vi.fn().mockRejectedValue(new Error('no')) }));
    await flush();
    expect(hook.current.status).toBe('available');
  });

  it('re-checks on device changes and stops listening on unmount', async () => {
    let devices: { kind: string }[] = [];
    let trigger: () => void = () => undefined;
    const off = vi.fn();
    const hook = mount(() =>
      env({
        enumerateDevices: vi.fn(async () => devices),
        onDeviceChange: (listener) => {
          trigger = listener;
          return off;
        },
      }),
    );
    await flush();
    expect(hook.current.reason).toBe('noMicrophone');

    devices = [{ kind: 'audioinput' }];
    trigger();
    await flush();
    expect(hook.current.status).toBe('available');

    hook.unmount();
    expect(off).toHaveBeenCalled();
    devices = [];
    trigger();
    await flush();
    expect(hook.current.status).toBe('available');
  });

  it('uses the browser environment by default', () => {
    expect(mount().current.status).toBe('checking');
  });

  it('ignores a permission result that arrives after unmount', async () => {
    let resolvePermission: ((value: PermissionStatus) => void) | undefined;
    const queryPermission = vi.fn(
      () =>
        new Promise<PermissionStatus>((resolve) => {
          resolvePermission = resolve;
        }),
    );
    const hook = mount(() => env({ queryPermission }));

    hook.unmount();
    resolvePermission?.(permission('granted') as unknown as PermissionStatus);
    await flush();

    expect(hook.current.status).toBe('checking');
  });

  it('swallows unexpected probe failures from the initial, permission and device checks', async () => {
    const initialFailure = Object.defineProperty(env(), 'isSecureContext', {
      get: () => {
        throw new Error('probe failed');
      },
    });
    const initial = mount(() => initialFailure);
    await flush();
    expect(initial.current.status).toBe('checking');

    const status = permission('granted');
    let shouldFail = false;
    const permissionEnv = Object.defineProperty(
      env({
        queryPermission: vi.fn().mockResolvedValue(status as unknown as PermissionStatus),
      }),
      'isSecureContext',
      {
        get: () => {
          if (shouldFail) {
            throw new Error('permission probe failed');
          }
          return true;
        },
      },
    );
    const permissionHook = mount(() => permissionEnv);
    await flush();
    shouldFail = true;
    status.listeners[0]();
    await flush();
    expect(permissionHook.current.status).toBe('available');

    shouldFail = false;
    let deviceListener: (() => void) | undefined;
    const deviceEnv = Object.defineProperty(
      env({
        onDeviceChange: (listener) => {
          deviceListener = listener;
          return vi.fn();
        },
      }),
      'isSecureContext',
      {
        get: () => {
          if (shouldFail) {
            throw new Error('device probe failed');
          }
          return true;
        },
      },
    );
    const deviceHook = mount(() => deviceEnv);
    await flush();
    shouldFail = true;
    deviceListener?.();
    await flush();
    expect(deviceHook.current.status).toBe('available');
  });
});
