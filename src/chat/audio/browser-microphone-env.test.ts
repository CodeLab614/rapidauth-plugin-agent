import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBrowserMicrophoneEnv } from './browser-microphone-env';

describe('getBrowserMicrophoneEnv', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns null without a window or navigator', () => {
    vi.stubGlobal('window', undefined);
    expect(getBrowserMicrophoneEnv()).toBeNull();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', undefined);
    expect(getBrowserMicrophoneEnv()).toBeNull();
  });

  it('exposes every capability of a full browser', async () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    const query = vi.fn().mockResolvedValue({ state: 'granted' });
    vi.stubGlobal('window', { isSecureContext: true, AudioContext: vi.fn() });
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockResolvedValue([{ kind: 'audioinput' }]),
        addEventListener,
        removeEventListener,
      },
      permissions: { query },
    });

    const env = getBrowserMicrophoneEnv();

    expect(env).toMatchObject({
      isSecureContext: true,
      hasAudioContext: true,
      hasGetUserMedia: true,
    });
    expect(await env?.enumerateDevices?.()).toEqual([{ kind: 'audioinput' }]);
    await env?.queryPermission?.();
    expect(query).toHaveBeenCalledWith({ name: 'microphone' });
    const listener = vi.fn();
    const off = env?.onDeviceChange?.(listener);
    expect(addEventListener).toHaveBeenCalledWith('devicechange', listener);
    off?.();
    expect(removeEventListener).toHaveBeenCalledWith('devicechange', listener);
  });

  it('reports missing APIs as null capabilities', () => {
    vi.stubGlobal('window', { isSecureContext: false, webkitAudioContext: vi.fn() });
    vi.stubGlobal('navigator', {});

    const env = getBrowserMicrophoneEnv();

    expect(env).toMatchObject({ hasAudioContext: true, hasGetUserMedia: false });
    expect(env?.enumerateDevices).toBeNull();
    expect(env?.queryPermission).toBeNull();
    expect(env?.onDeviceChange).toBeNull();
  });

  it('reports no audio context when neither constructor exists', () => {
    vi.stubGlobal('window', { isSecureContext: true });
    vi.stubGlobal('navigator', { mediaDevices: {} });
    expect(getBrowserMicrophoneEnv()?.hasAudioContext).toBe(false);
  });
});
