import { describe, expect, it } from 'vitest';
import { isDictationSubmissionBlocked } from './is-dictation-submission-blocked';

describe('isDictationSubmissionBlocked', () => {
  it('blocks while recording or while a live preview is present', () => {
    expect(isDictationSubmissionBlocked(true, null)).toBe(true);
    expect(isDictationSubmissionBlocked(false, 'live preview')).toBe(true);
  });

  it('allows submission when dictation has ended and no live preview remains', () => {
    expect(isDictationSubmissionBlocked(false, null)).toBe(false);
  });
});
