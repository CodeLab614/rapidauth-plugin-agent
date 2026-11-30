import type { MicrophoneProbeEnv } from './types';

/**
 * Builds the real browser probe environment, or null on the server.
 */
export function getBrowserMicrophoneEnv(): MicrophoneProbeEnv | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return null;
  }

  const devices = navigator.mediaDevices;
  const { permissions } = navigator;

  return {
    isSecureContext: window.isSecureContext,
    hasAudioContext:
      typeof window.AudioContext !== 'undefined' ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !==
        'undefined',
    hasGetUserMedia: typeof devices?.getUserMedia === 'function',
    enumerateDevices:
      typeof devices?.enumerateDevices === 'function' ? () => devices.enumerateDevices() : null,
    queryPermission:
      typeof permissions?.query === 'function'
        ? () => permissions.query({ name: 'microphone' })
        : null,
    onDeviceChange: devices?.addEventListener
      ? (listener) => {
          devices.addEventListener('devicechange', listener);
          return () => devices.removeEventListener('devicechange', listener);
        }
      : null,
  };
}
