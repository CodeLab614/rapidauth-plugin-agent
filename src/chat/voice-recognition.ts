import type { Locale } from '@/lib/i18n/locale';

// Minimal structural shape of a single Web Speech recognition alternative.
export interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
}

// Minimal structural shape of a single Web Speech recognition result entry.
export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

// Minimal structural shape of the list of Web Speech recognition results.
export interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike | undefined;
}

// Minimal structural shape of the Web Speech onresult event payload.
export interface SpeechRecognitionResultEventLike {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

// Minimal structural shape of the Web Speech onerror event payload.
export interface SpeechRecognitionErrorEventLike {
  readonly error?: string;
}

// Minimal structural shape of a browser SpeechRecognition instance.
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

// Constructor signature for browser SpeechRecognition implementations.
export type SpeechRecognitionConstructorLike = new () => SpeechRecognitionLike;

// Normalized dictation error codes mapped to localized UI feedback.
export type VoiceDictationErrorCode =
  'permissionDenied' | 'noSpeech' | 'noMicrophone' | 'network' | 'unsupported' | 'unknown';

// Final and interim transcript text extracted from a recognition event.
export interface TranscriptSegments {
  finalText: string;
  interimText: string;
}

// BCP-47 speech recognition language tags per supported application locale.
const SPEECH_RECOGNITION_LANGUAGES: Record<Locale, string> = {
  en: 'en-US',
  es: 'es-ES',
};

/**
 * Maps an application locale into the BCP-47 language tag expected by the
 * Web Speech API.
 */
export function getSpeechRecognitionLanguage(locale: Locale): string {
  return SPEECH_RECOGNITION_LANGUAGES[locale];
}

/**
 * Resolves the browser SpeechRecognition constructor (standard or webkit
 * prefixed) from the provided target or global window, returning null when
 * unavailable.
 */
export function getSpeechRecognitionConstructor(
  target?: unknown,
): SpeechRecognitionConstructorLike | null {
  let host: unknown = target;

  if (host === undefined && typeof window !== 'undefined') {
    host = window;
  }

  if (typeof host !== 'object' || host === null) {
    return null;
  }

  const record = host as Record<string, unknown>;
  const standard = record.SpeechRecognition;

  if (typeof standard === 'function') {
    return standard as SpeechRecognitionConstructorLike;
  }

  const prefixed = record.webkitSpeechRecognition;

  if (typeof prefixed === 'function') {
    return prefixed as SpeechRecognitionConstructorLike;
  }

  return null;
}

/**
 * Maps a raw Web Speech API error code into a normalized plugin error code
 * suitable for localized user feedback.
 */
export function mapSpeechRecognitionError(code: string | undefined): VoiceDictationErrorCode {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'permissionDenied';
    case 'no-speech':
      return 'noSpeech';
    case 'audio-capture':
      return 'noMicrophone';
    case 'network':
      return 'network';
    default:
      return 'unknown';
  }
}

/**
 * Splits a Web Speech recognition event into trimmed final and interim
 * transcript segments starting at event.resultIndex.
 */
export function extractTranscriptSegments(
  event: SpeechRecognitionResultEventLike,
): TranscriptSegments {
  const finalParts: string[] = [];
  const interimParts: string[] = [];
  const startIndex = Math.max(0, event.resultIndex);

  for (let index = startIndex; index < event.results.length; index += 1) {
    const result = event.results[index];
    const transcript = result?.[0]?.transcript.trim() ?? '';

    if (transcript.length > 0) {
      if (result?.isFinal) {
        finalParts.push(transcript);
      } else {
        interimParts.push(transcript);
      }
    }
  }

  return {
    finalText: finalParts.join(' '),
    interimText: interimParts.join(' '),
  };
}

/**
 * Appends trimmed dictated text to existing composer input, inserting a single
 * space when the existing text does not already end with whitespace.
 */
export function appendDictatedText(existingText: string, dictatedText: string): string {
  const trimmed = dictatedText.trim();

  if (trimmed.length === 0) {
    return existingText;
  }

  if (existingText.length === 0) {
    return trimmed;
  }

  if (/\s$/.test(existingText)) {
    return `${existingText}${trimmed}`;
  }

  return `${existingText} ${trimmed}`;
}
