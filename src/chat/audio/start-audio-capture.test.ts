import { afterEach, describe, expect, it, vi } from 'vitest';
import { startAudioCapture } from './start-audio-capture';
import type { AudioCaptureEnv } from './types';

const mocks = vi.hoisted(() => ({ registerCaptureWorklet: vi.fn() }));
vi.mock('./capture-worklet', () => ({ registerCaptureWorklet: mocks.registerCaptureWorklet }));

/** Builds a fake Web Audio environment and exposes its spies. */
function buildEnv(state: AudioContextState = 'running') {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const node = { port: {} as { onmessage: unknown }, connect: vi.fn(), disconnect: vi.fn() };
  const source = { connect: vi.fn(), disconnect: vi.fn() };
  const mute = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
  const context = {
    state,
    sampleRate: 48_000,
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    createMediaStreamSource: vi.fn(() => source),
    createGain: vi.fn(() => mute),
  };
  const env: AudioCaptureEnv = {
    isSecureContext: true,
    getUserMedia: vi.fn().mockResolvedValue(stream),
    createContext: () => context as unknown as AudioContext,
    createWorkletNode: () => node as unknown as AudioWorkletNode,
  };
  return { env, track, node, source, mute, context };
}

describe('startAudioCapture', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('wires the graph, forwards frames and releases everything', async () => {
    const { env, track, node, source, mute, context } = buildEnv();
    const onFrame = vi.fn();

    const capture = await startAudioCapture(env, onFrame);

    expect(capture.sampleRate).toBe(48_000);
    expect(mute.gain.value).toBe(0);
    expect(source.connect).toHaveBeenCalledWith(node);
    const frame = new Float32Array([0.5]);
    (node.port.onmessage as (event: { data: Float32Array }) => void)({ data: frame });
    expect(onFrame).toHaveBeenCalledWith(frame);

    capture.release();
    expect(track.stop).toHaveBeenCalled();
    expect(source.disconnect).toHaveBeenCalled();
    expect(node.port.onmessage).toBeNull();
    expect(context.close).toHaveBeenCalled();
  });

  it('resumes a suspended context and skips closing a closed one', async () => {
    const suspended = buildEnv('suspended');
    await startAudioCapture(suspended.env, vi.fn());
    expect(suspended.context.resume).toHaveBeenCalled();

    const closed = buildEnv('closed');
    const capture = await startAudioCapture(closed.env, vi.fn());
    capture.release();
    expect(closed.context.close).not.toHaveBeenCalled();
  });

  it('ignores an asynchronous context close failure during release', async () => {
    const { env, context } = buildEnv();
    context.close.mockRejectedValueOnce(new Error('close failed'));
    const capture = await startAudioCapture(env, vi.fn());

    capture.release();
    await Promise.resolve();

    expect(context.close).toHaveBeenCalledOnce();
  });

  it('rejects when getUserMedia is unavailable', async () => {
    const { env } = buildEnv();
    await expect(startAudioCapture({ ...env, getUserMedia: null }, vi.fn())).rejects.toThrow(
      'getUserMedia is unavailable',
    );
  });

  it('rejects with the permission error and acquires nothing', async () => {
    const { env } = buildEnv();
    const denied = new DOMException('no', 'NotAllowedError');
    env.getUserMedia = vi.fn().mockRejectedValue(denied);
    await expect(startAudioCapture(env, vi.fn())).rejects.toBe(denied);
  });

  it('releases the microphone when the worklet fails to register', async () => {
    const { env, track, context } = buildEnv();
    mocks.registerCaptureWorklet.mockRejectedValueOnce(new Error('worklet'));

    await expect(startAudioCapture(env, vi.fn())).rejects.toThrow('worklet');
    expect(track.stop).toHaveBeenCalled();
    expect(context.close).toHaveBeenCalled();
  });

  it('releases the microphone when the context cannot be created', async () => {
    const { env, track } = buildEnv();
    env.createContext = () => {
      throw new Error('ctx');
    };
    await expect(startAudioCapture(env, vi.fn())).rejects.toThrow('ctx');
    expect(track.stop).toHaveBeenCalled();
  });
});
