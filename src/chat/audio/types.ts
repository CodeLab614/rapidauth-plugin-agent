// Error code reported by the dictation hook.
export type DictationErrorCode =
  | 'permissionDenied'
  | 'noMicrophone'
  | 'insecureContext'
  | 'tooLong'
  | 'transcriptionFailed'
  | 'transcriptionUnavailable'
  | 'liveDictationFailed'
  | 'noSpeech'
  | 'unknown';

// Lifecycle status of one dictation session.
export type DictationStatus = 'idle' | 'recording' | 'transcribing';

// Browser audio primitives, injectable so tests can replace the real devices.
export interface AudioCaptureEnv {
  isSecureContext: boolean;
  getUserMedia: ((constraints: MediaStreamConstraints) => Promise<MediaStream>) | null;
  createContext: () => AudioContext;
  createWorkletNode: (context: AudioContext) => AudioWorkletNode;
}

// Handle to a running microphone capture.
export interface AudioCapture {
  sampleRate: number;
  release: () => void;
}

// Reason the microphone cannot be used for dictation.
export type MicrophoneUnavailableReason =
  'noMicrophone' | 'permissionDenied' | 'insecureContext' | 'unsupported';

// Result of probing the microphone before the person tries to dictate.
export type MicrophoneStatus = 'checking' | 'available' | 'unavailable';

// Browser APIs the microphone availability check reads, injectable for tests.
export interface MicrophoneProbeEnv {
  isSecureContext: boolean;
  hasAudioContext: boolean;
  hasGetUserMedia: boolean;
  enumerateDevices: (() => Promise<{ kind: string }[]>) | null;
  queryPermission: (() => Promise<PermissionStatus>) | null;
  /** Subscribes to device plug/unplug events and returns the unsubscribe function. */
  onDeviceChange: ((listener: () => void) => () => void) | null;
}
