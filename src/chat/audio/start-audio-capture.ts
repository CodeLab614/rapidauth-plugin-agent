import { registerCaptureWorklet } from './capture-worklet';
import type { AudioCapture, AudioCaptureEnv } from './types';

/**
 * Opens the microphone and streams its mono Float32 frames to a callback via
 * an AudioWorklet. Resolves with the context sample rate and a release function
 * that stops every track and closes the context. Rejects with the underlying
 * browser error (for example a getUserMedia DOMException) after cleaning up.
 */
export async function startAudioCapture(
  env: AudioCaptureEnv,
  onFrame: (frame: Float32Array) => void,
): Promise<AudioCapture> {
  if (!env.getUserMedia) {
    throw new Error('getUserMedia is unavailable');
  }

  const stream = await env.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });

  let context: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let node: AudioWorkletNode | null = null;
  let mute: GainNode | null = null;

  const release = (): void => {
    if (node) {
      node.port.onmessage = null;
    }
    source?.disconnect();
    node?.disconnect();
    mute?.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined);
    }
  };

  try {
    context = env.createContext();
    if (context.state === 'suspended') {
      await context.resume();
    }
    await registerCaptureWorklet(context);

    node = env.createWorkletNode(context);
    node.port.onmessage = (event: MessageEvent<Float32Array>) => onFrame(event.data);

    source = context.createMediaStreamSource(stream);
    // A muted gain keeps the graph pulling frames without playing the microphone.
    mute = context.createGain();
    mute.gain.value = 0;
    source.connect(node);
    node.connect(mute);
    mute.connect(context.destination);

    return { sampleRate: context.sampleRate, release };
  } catch (error) {
    release();
    throw error;
  }
}
