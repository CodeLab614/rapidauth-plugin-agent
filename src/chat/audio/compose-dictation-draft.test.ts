import { describe, expect, it } from 'vitest';
import { composeDictationDraft } from './compose-dictation-draft';

describe('composeDictationDraft', () => {
  it('joins the prior draft, closed phrases, and provisional phrase without duplicate spaces', () => {
    expect(composeDictationDraft(' Keep this  ', [' first ', 'second'], ' partial ')).toBe(
      'Keep this first second partial',
    );
  });

  it('preserves intentional newlines in the prior draft', () => {
    expect(composeDictationDraft('Keep\nthis', [' phrase'], '')).toBe('Keep\nthis phrase');
  });

  it('returns an empty draft when every part is blank', () => {
    expect(composeDictationDraft(' ', [], '\n')).toBe('');
  });
});
