'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Locale } from '@/lib/i18n/locale';
import {
  extractTranscriptSegments,
  getSpeechRecognitionConstructor,
  getSpeechRecognitionLanguage,
  mapSpeechRecognitionError,
  type SpeechRecognitionLike,
  type VoiceDictationErrorCode,
} from '../../../chat/voice-recognition';

// Configuration options accepted by the browser voice dictation hook.
export interface UseVoiceDictationOptions {
  locale: Locale;
  onFinalTranscript: (text: string) => void;
  recognitionTarget?: unknown;
}

// Reactive state and controls returned by the browser voice dictation hook.
export interface UseVoiceDictationResult {
  isSupported: boolean;
  isListening: boolean;
  interimTranscript: string;
  error: VoiceDictationErrorCode | null;
  start: () => void;
  stop: () => void;
  toggle: () => void;
  clearError: () => void;
}

/** No-op subscription for browser speech capability detection. */
function subscribeToSpeechSupport(): () => void {
  return () => undefined;
}

/** Server snapshot always returns false to prevent hydration mismatches. */
function getServerSpeechSupport(): boolean {
  return false;
}

/**
 * Manages browser-native Web Speech API dictation lifecycle, live interim
 * transcripts, normalized error reporting, and safe microphone cleanup on
 * unmount.
 */
export function useVoiceDictation({
  locale,
  onFinalTranscript,
  recognitionTarget,
}: UseVoiceDictationOptions): UseVoiceDictationResult {
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<VoiceDictationErrorCode | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalTranscriptRef = useRef(onFinalTranscript);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const isSupported = useSyncExternalStore(
    subscribeToSpeechSupport,
    () => getSpeechRecognitionConstructor(recognitionTarget) !== null,
    getServerSpeechSupport,
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const stop = useCallback(() => {
    const active = recognitionRef.current;
    recognitionRef.current = null;
    setIsListening(false);
    setInterimTranscript('');

    if (active) {
      try {
        active.stop();
      } catch {
        // Ignore stop errors if the browser already closed the recognition session.
      }
    }
  }, []);

  const start = useCallback(() => {
    setError(null);

    const RecognitionConstructor = getSpeechRecognitionConstructor(recognitionTarget);

    if (!RecognitionConstructor) {
      setError('unsupported');
      return;
    }

    if (recognitionRef.current !== null) {
      return;
    }

    const recognition = new RecognitionConstructor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = getSpeechRecognitionLanguage(locale);

    recognition.onstart = () => {
      setIsListening(true);
      setError(null);
    };

    recognition.onresult = (event) => {
      const { finalText, interimText } = extractTranscriptSegments(event);

      if (finalText.length > 0) {
        onFinalTranscriptRef.current(finalText);
      }

      setInterimTranscript(interimText);
    };

    recognition.onerror = (event) => {
      if (event.error === 'aborted') {
        return;
      }

      setError(mapSpeechRecognitionError(event.error));
      setIsListening(false);
      setInterimTranscript('');
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }

      setIsListening(false);
      setInterimTranscript('');
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setInterimTranscript('');
      setError('unknown');
    }
  }, [locale, recognitionTarget]);

  const toggle = useCallback(() => {
    if (isListening) {
      stop();
    } else {
      start();
    }
  }, [isListening, start, stop]);

  useEffect(
    () => () => {
      const active = recognitionRef.current;
      recognitionRef.current = null;

      if (!active) {
        return;
      }

      active.onstart = null;
      active.onresult = null;
      active.onerror = null;
      active.onend = null;

      try {
        active.abort();
      } catch {
        try {
          active.stop();
        } catch {
          // Ignore cleanup errors if the recognition instance is already closed.
        }
      }
    },
    [],
  );

  return {
    isSupported,
    isListening,
    interimTranscript,
    error,
    start,
    stop,
    toggle,
    clearError,
  };
}
