import { describe, expect, it } from 'vitest';
import {
  CAPTURE_PROCESSOR_NAME,
  MAX_DICTATION_SECONDS,
  TARGET_SAMPLE_RATE,
  TRANSCRIBE_ENDPOINT,
} from './constants';

describe('chat/audio/constants', () => {
  it('exposes the dictation constants', () => {
    expect(TARGET_SAMPLE_RATE).toBe(16_000);
    expect(MAX_DICTATION_SECONDS).toBe(120);
    expect(CAPTURE_PROCESSOR_NAME).toBe('rapidauth-agent-capture');
    expect(TRANSCRIBE_ENDPOINT).toBe('/api/extensions/agent/transcribe');
  });
});
