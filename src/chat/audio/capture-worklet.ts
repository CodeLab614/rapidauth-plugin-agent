import { CAPTURE_PROCESSOR_NAME } from './constants';

// Source of the AudioWorklet processor that forwards channel-0 frames to the main thread.
export const CAPTURE_WORKLET_SOURCE = `
class CaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length > 0) {
      this.port.postMessage(new Float32Array(channel));
    }
    return true;
  }
}
registerProcessor('${CAPTURE_PROCESSOR_NAME}', CaptureProcessor);
`;

/**
 * Registers the capture processor on an AudioContext through a temporary Blob
 * URL, since Next.js cannot bundle standalone worklet files.
 */
export async function registerCaptureWorklet(context: AudioContext): Promise<void> {
  const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET_SOURCE], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
