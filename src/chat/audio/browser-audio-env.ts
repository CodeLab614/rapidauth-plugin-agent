import { CAPTURE_PROCESSOR_NAME } from './constants';
import type { AudioCaptureEnv } from './types';

// AudioContext constructor, including the legacy WebKit-prefixed name.
type AudioContextConstructor = typeof AudioContext;

/**
 * Builds the real browser audio environment, or null when the browser has no
 * Web Audio support (or when running on the server).
 */
export function getBrowserAudioEnv(): AudioCaptureEnv | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const Ctor: AudioContextConstructor | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!Ctor) {
    return null;
  }

  const devices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;

  return {
    isSecureContext: window.isSecureContext,
    getUserMedia: devices?.getUserMedia ? (constraints) => devices.getUserMedia(constraints) : null,
    // The context runs at the hardware rate; the audio is resampled afterwards.
    createContext: () => new Ctor(),
    createWorkletNode: (context) => new AudioWorkletNode(context, CAPTURE_PROCESSOR_NAME),
  };
}
