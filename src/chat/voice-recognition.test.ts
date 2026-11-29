import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appendDictatedText,
  extractTranscriptSegments,
  getSpeechRecognitionConstructor,
  getSpeechRecognitionLanguage,
  mapSpeechRecognitionError,
  type SpeechRecognitionConstructorLike,
  type SpeechRecognitionResultEventLike,
} from './voice-recognition';

// Minimal mock constructor used to verify standard and webkit constructor lookup.
class MockSpeechRecognition {
  lang = '';

  continuous = false;

  interimResults = false;

  onstart = null;

  onresult = null;

  onerror = null;

  onend = null;

  start = vi.fn();

  stop = vi.fn();

  abort = vi.fn();
}

describe('getSpeechRecognitionLanguage', () => {
  it('maps supported locales to BCP-47 speech recognition tags', () => {
    expect(getSpeechRecognitionLanguage('en')).toBe('en-US');
    expect(getSpeechRecognitionLanguage('es')).toBe('es-ES');
  });
});

describe('getSpeechRecognitionConstructor', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('prefers the standard SpeechRecognition constructor when present', () => {
    const standard = MockSpeechRecognition as unknown as SpeechRecognitionConstructorLike;
    const webkit =
      class extends MockSpeechRecognition {} as unknown as SpeechRecognitionConstructorLike;

    expect(
      getSpeechRecognitionConstructor({
        SpeechRecognition: standard,
        webkitSpeechRecognition: webkit,
      }),
    ).toBe(standard);
  });

  it('falls back to webkitSpeechRecognition when standard is missing or invalid', () => {
    const webkit = MockSpeechRecognition as unknown as SpeechRecognitionConstructorLike;

    expect(
      getSpeechRecognitionConstructor({
        SpeechRecognition: 'not-a-function',
        webkitSpeechRecognition: webkit,
      }),
    ).toBe(webkit);
  });

  it('returns null for missing, primitive, or unsupported targets', () => {
    expect(getSpeechRecognitionConstructor(null)).toBeNull();
    expect(getSpeechRecognitionConstructor('window')).toBeNull();
    expect(getSpeechRecognitionConstructor({})).toBeNull();
    expect(getSpeechRecognitionConstructor({ webkitSpeechRecognition: 123 })).toBeNull();
  });

  it('reads from global window when no target is provided', () => {
    const standard = MockSpeechRecognition as unknown as SpeechRecognitionConstructorLike;

    expect(getSpeechRecognitionConstructor()).toBeNull();

    vi.stubGlobal('window', { SpeechRecognition: standard });
    expect(getSpeechRecognitionConstructor()).toBe(standard);
  });
});

describe('mapSpeechRecognitionError', () => {
  it.each([
    ['not-allowed', 'permissionDenied'],
    ['service-not-allowed', 'permissionDenied'],
    ['no-speech', 'noSpeech'],
    ['audio-capture', 'noMicrophone'],
    ['network', 'network'],
    ['aborted', 'unknown'],
    ['language-not-supported', 'unknown'],
    [undefined, 'unknown'],
  ] as const)('maps %s to %s', (rawCode, expected) => {
    expect(mapSpeechRecognitionError(rawCode)).toBe(expected);
  });
});

describe('extractTranscriptSegments', () => {
  it('splits final and interim results starting from resultIndex and trims whitespace', () => {
    const event: SpeechRecognitionResultEventLike = {
      resultIndex: 1,
      results: {
        length: 5,
        0: {
          isFinal: true,
          length: 1,
          0: { transcript: 'ignored earlier segment' },
        },
        1: {
          isFinal: true,
          length: 1,
          0: { transcript: '  Show active users  ' },
        },
        2: { isFinal: true, length: 1, 0: { transcript: 'from today' } },
        3: { isFinal: false, length: 1, 0: { transcript: '  please ' } },
        4: { isFinal: false, length: 1, 0: { transcript: '   ' } },
      },
    };

    expect(extractTranscriptSegments(event)).toEqual({
      finalText: 'Show active users from today',
      interimText: 'please',
    });
  });

  it('handles negative resultIndex, sparse entries, and missing alternatives safely', () => {
    const event: SpeechRecognitionResultEventLike = {
      resultIndex: -2,
      results: {
        length: 3,
        0: undefined,
        1: { isFinal: false, length: 0 },
        2: { isFinal: true, length: 1, 0: { transcript: 'Done' } },
      },
    };

    expect(extractTranscriptSegments(event)).toEqual({
      finalText: 'Done',
      interimText: '',
    });
  });
});

describe('appendDictatedText', () => {
  it('returns existing text unchanged when dictated text is blank', () => {
    expect(appendDictatedText('Hello', '')).toBe('Hello');
    expect(appendDictatedText('Hello', '   \n\t  ')).toBe('Hello');
  });

  it('returns trimmed dictated text when existing text is empty', () => {
    expect(appendDictatedText('', '  List recent logs  ')).toBe('List recent logs');
  });

  it('appends without duplicating trailing whitespace', () => {
    expect(appendDictatedText('Hello ', 'world')).toBe('Hello world');
    expect(appendDictatedText('Hello\n', '  world  ')).toBe('Hello\nworld');
  });

  it('inserts a single space when existing text does not end with whitespace', () => {
    expect(appendDictatedText('Hello', '  world  ')).toBe('Hello world');
  });
});
