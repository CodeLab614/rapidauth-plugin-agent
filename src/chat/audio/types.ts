// Error code reported by the dictation hook.
export type DictationErrorCode =
  | 'permissionDenied'
  | 'noMicrophone'
  | 'insecureContext'
  | 'tooLong'
  | 'transcriptionFailed'
  | 'transcriptionUnavailable'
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
