import type { DictationErrorCode } from './types';

/**
 * Maps a failed transcription response (HTTP status and API code) into a
 * dictation error code the interface can localize.
 */
export function mapTranscriptionError(status: number, code?: string): DictationErrorCode {
  if (status === 413 || code === 'AUDIO_TOO_LONG') {
    return 'tooLong';
  }
  if (status === 503 || code === 'TRANSCRIPTION_UNAVAILABLE') {
    return 'transcriptionUnavailable';
  }
  return 'transcriptionFailed';
}
