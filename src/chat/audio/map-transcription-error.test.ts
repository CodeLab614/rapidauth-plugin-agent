import { describe, expect, it } from 'vitest';
import { mapTranscriptionError } from './map-transcription-error';

describe('mapTranscriptionError', () => {
  it('maps size, availability and generic failures', () => {
    expect(mapTranscriptionError(413)).toBe('tooLong');
    expect(mapTranscriptionError(400, 'AUDIO_TOO_LONG')).toBe('tooLong');
    expect(mapTranscriptionError(503)).toBe('transcriptionUnavailable');
    expect(mapTranscriptionError(502, 'TRANSCRIPTION_UNAVAILABLE')).toBe(
      'transcriptionUnavailable',
    );
    expect(mapTranscriptionError(502)).toBe('transcriptionFailed');
  });
});
