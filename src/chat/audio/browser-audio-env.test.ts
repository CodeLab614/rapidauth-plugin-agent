import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBrowserAudioEnv } from './browser-audio-env';

describe('getBrowserAudioEnv', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns null without a window', () => {
    vi.stubGlobal('window', undefined);
    expect(getBrowserAudioEnv()).toBeNull();
  });

  it('returns null when Web Audio is unavailable', () => {
    vi.stubGlobal('window', { isSecureContext: true });
    expect(getBrowserAudioEnv()).toBeNull();
  });

  it('builds the environment from AudioContext and mediaDevices', async () => {
    const FakeContext = vi.fn();
    const FakeNode = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue('stream');
    vi.stubGlobal('window', { AudioContext: FakeContext, isSecureContext: true });
    vi.stubGlobal('AudioWorkletNode', FakeNode);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    const env = getBrowserAudioEnv();

    expect(env?.isSecureContext).toBe(true);
    expect(await env?.getUserMedia?.({ audio: true })).toBe('stream');
    const context = env?.createContext();
    expect(context).toBeInstanceOf(FakeContext);
    env?.createWorkletNode(context as AudioContext);
    expect(FakeNode).toHaveBeenCalledWith(context, 'rapidauth-agent-capture');
  });

  it('uses the WebKit-prefixed context and reports missing getUserMedia', () => {
    const FakeContext = vi.fn();
    vi.stubGlobal('window', { webkitAudioContext: FakeContext, isSecureContext: false });
    vi.stubGlobal('navigator', {});

    const env = getBrowserAudioEnv();

    expect(env?.getUserMedia).toBeNull();
    expect(env?.createContext()).toBeInstanceOf(FakeContext);
  });

  it('handles a missing navigator', () => {
    vi.stubGlobal('window', { AudioContext: vi.fn(), isSecureContext: true });
    vi.stubGlobal('navigator', undefined);
    expect(getBrowserAudioEnv()?.getUserMedia).toBeNull();
  });
});
