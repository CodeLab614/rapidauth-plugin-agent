'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Locale } from '@/lib/i18n/locale';
import { transcriptionEngineSchema } from '../../../gateway/contract';
import type { AgentProvider, TranscriptionEngine } from '../../../gateway/contract';
import { getBrowserAudioEnv } from '../../../chat/audio/browser-audio-env';
import { computeRmsLevel } from '../../../chat/audio/compute-rms-level';
import { composeDictationDraft } from '../../../chat/audio/compose-dictation-draft';
import { postDictationAction } from '../../../chat/audio/post-dictation-action';
import { sendDictationChunk } from '../../../chat/audio/send-dictation-chunk';
import { finishDictationSession } from '../../../chat/audio/finish-dictation-session';
import {
  MAX_DICTATION_SECONDS,
  TARGET_SAMPLE_RATE,
  TRANSCRIBE_ENDPOINT,
} from '../../../chat/audio/constants';
import { downsampleTo16k } from '../../../chat/audio/downsample-to-16k';
import { encodePcm16Base64 } from '../../../chat/audio/encode-pcm16-base64';
import { mapMediaError } from '../../../chat/audio/map-media-error';
import { mapTranscriptionError } from '../../../chat/audio/map-transcription-error';
import { mergeChunks } from '../../../chat/audio/merge-chunks';
import { startAudioCapture } from '../../../chat/audio/start-audio-capture';
import { startLiveDictationSession } from '../../../chat/audio/start-live-dictation-session';
import type {
  AudioCapture,
  AudioCaptureEnv,
  DictationErrorCode,
  DictationStatus,
} from '../../../chat/audio/types';

// Minimum interval in milliseconds between loudness level state updates.
const LEVEL_UPDATE_INTERVAL_MS = 80;

// Interval in milliseconds at which the elapsed timer is refreshed.
const TIMER_TICK_MS = 250;

// Minimum number of 16 kHz samples (0.4 seconds) worth transcribing.
const MIN_SAMPLES = TARGET_SAMPLE_RATE * 0.4;

// Peak 0-1 level below which a recording counts as silence, since Whisper hallucinates on it.
export const SPEECH_LEVEL_THRESHOLD = 0.06;

// Options accepted by the audio dictation hook.
export interface UseAudioDictationOptions {
  /** Locale of the interface; the server derives the language from the request. */
  locale: Locale;
  onTranscript: (text: string) => void;
  /** Current composer draft used as the prefix of a live preview. */
  draft?: string;
  /** Receives a live preview, or null when it should be cleared. */
  onLiveDraft?: (text: string | null) => void;
  /** Provider currently selected in the chat, preferred for transcription when it can hear audio. */
  provider?: AgentProvider | '';
  /** Model currently selected in the chat. */
  model?: string;
  /** Replaces the browser audio environment (tests). */
  getEnv?: () => AudioCaptureEnv | null;
  /** Replaces the global fetch (tests). */
  fetchFn?: typeof fetch;
}

// State and controls returned by the audio dictation hook.
export interface UseAudioDictationResult {
  isSupported: boolean;
  status: DictationStatus;
  level: number;
  elapsedSeconds: number;
  error: DictationErrorCode | null;
  /** Engine that transcribed the last recording, or null before the first one. */
  engine: TranscriptionEngine | null;
  isLive: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  cancel: () => void;
  toggle: () => void;
  clearError: () => void;
}

/**
 * Subscribes to nothing: browser audio support never changes after load.
 */
function subscribeNoop(): () => void {
  return () => undefined;
}

/**
 * Records the microphone with an AudioWorklet, resamples to 16 kHz PCM16 and
 * sends it to the plugin transcription route, calling onTranscript with the
 * resulting text. Releases the microphone and aborts requests on cancel/unmount.
 */
export function useAudioDictation({
  onTranscript,
  provider,
  model,
  getEnv = getBrowserAudioEnv,
  fetchFn,
  draft = '',
  onLiveDraft,
}: UseAudioDictationOptions): UseAudioDictationResult {
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [level, setLevel] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<DictationErrorCode | null>(null);
  const [engine, setEngine] = useState<TranscriptionEngine | null>(null);
  const [isLive, setIsLive] = useState(false);

  const statusRef = useRef<DictationStatus>('idle');
  const captureRef = useRef<AudioCapture | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const tokenRef = useRef(0);
  const lastLevelAtRef = useRef(0);
  const peakLevelRef = useRef(0);
  const liveSessionRef = useRef<string | null>(null);
  const liveFrameQueueRef = useRef<Float32Array[]>([]);
  const liveFinalsRef = useRef<string[]>([]);
  const livePartialRef = useRef('');
  const liveSequenceRef = useRef(0);
  const liveInFlightRef = useRef(false);
  const liveRequestRef = useRef<Promise<void> | null>(null);
  const liveChunkMaxSecondsRef = useRef(2);
  const liveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const liveStartedRef = useRef(false);
  const draftRef = useRef(draft);
  const onLiveDraftRef = useRef(onLiveDraft);
  const onTranscriptRef = useRef(onTranscript);
  const stopRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    draftRef.current = draft;
    onLiveDraftRef.current = onLiveDraft;
  }, [draft, onLiveDraft]);

  // Support is read on the client only; the server snapshot is always unsupported.
  const isSupported = useSyncExternalStore(
    subscribeNoop,
    () => getEnv() !== null,
    () => false,
  );

  const updateStatus = useCallback((next: DictationStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const releaseCapture = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    captureRef.current?.release();
    captureRef.current = null;
    if (liveIntervalRef.current) {
      clearInterval(liveIntervalRef.current);
      liveIntervalRef.current = null;
    }
    setLevel(0);
  }, []);

  const cancel = useCallback(() => {
    tokenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    releaseCapture();
    chunksRef.current = [];
    liveFrameQueueRef.current = [];
    const sessionId = liveSessionRef.current;
    liveSessionRef.current = null;
    liveFrameQueueRef.current = [];
    liveInFlightRef.current = false;
    if (sessionId) {
      void postDictationAction(fetchFn ?? fetch, { action: 'cancel', sessionId }).catch(
        () => undefined,
      );
    }
    if (liveStartedRef.current) {
      onLiveDraftRef.current?.(null);
    }
    liveStartedRef.current = false;
    liveFinalsRef.current = [];
    livePartialRef.current = '';
    setIsLive(false);
    setElapsedSeconds(0);
    updateStatus('idle');
  }, [fetchFn, releaseCapture, updateStatus]);

  const start = useCallback(async () => {
    if (statusRef.current !== 'idle') {
      return;
    }

    const env = getEnv();
    setError(null);
    if (!env) {
      setError('unknown');
      return;
    }
    if (!env.isSecureContext || !env.getUserMedia) {
      setError('insecureContext');
      return;
    }

    tokenRef.current += 1;
    const token = tokenRef.current;
    updateStatus('recording');
    setIsLive(false);
    setElapsedSeconds(0);
    chunksRef.current = [];
    peakLevelRef.current = 0;

    let capture: AudioCapture;
    try {
      capture = await startAudioCapture(env, (frame) => {
        chunksRef.current.push(frame);
        liveFrameQueueRef.current.push(frame);
        peakLevelRef.current = Math.max(peakLevelRef.current, computeRmsLevel(frame));
        const now = Date.now();
        if (now - lastLevelAtRef.current >= LEVEL_UPDATE_INTERVAL_MS) {
          lastLevelAtRef.current = now;
          setLevel(computeRmsLevel(frame));
        }
      });
    } catch (captureError) {
      if (token === tokenRef.current) {
        updateStatus('idle');
        setError(mapMediaError(captureError, env.isSecureContext));
      }
      return;
    }

    if (token !== tokenRef.current) {
      capture.release();
      return;
    }

    captureRef.current = capture;
    const liveFetch = fetchFn ?? fetch;
    const liveSession = await startLiveDictationSession(liveFetch);
    if (token !== tokenRef.current && liveSession) {
      void postDictationAction(liveFetch, {
        action: 'cancel',
        sessionId: liveSession.sessionId,
      }).catch(() => undefined);
    }
    if (token === tokenRef.current && liveSession) {
      liveSessionRef.current = liveSession.sessionId;
      liveChunkMaxSecondsRef.current = liveSession.chunkMaxSeconds;
      liveStartedRef.current = true;
      liveFinalsRef.current = [];
      livePartialRef.current = '';
      liveSequenceRef.current = 0;
      liveInFlightRef.current = false;
      setIsLive(true);
      onLiveDraftRef.current?.(composeDictationDraft(draftRef.current, [], ''));
    } else {
      liveFrameQueueRef.current = [];
    }
    if (token !== tokenRef.current) {
      if (captureRef.current === capture) {
        captureRef.current = null;
        capture.release();
      }
      return;
    }
    const startedAt = Date.now();
    timerRef.current = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      setElapsedSeconds(Math.min(seconds, MAX_DICTATION_SECONDS));
      if (seconds >= MAX_DICTATION_SECONDS) {
        void stopRef.current();
      }
    }, TIMER_TICK_MS);
    if (liveSessionRef.current) {
      liveIntervalRef.current = setInterval(() => {
        if (liveInFlightRef.current || liveFrameQueueRef.current.length === 0) {
          return;
        }
        const merged = mergeChunks(liveFrameQueueRef.current);
        const maxSamples = Math.max(
          1,
          Math.floor(capture.sampleRate * liveChunkMaxSecondsRef.current),
        );
        const chunk = merged.slice(0, maxSamples);
        const remaining = merged.slice(maxSamples);
        liveFrameQueueRef.current = remaining.length > 0 ? [remaining] : [];
        const sessionId = liveSessionRef.current;
        if (!sessionId) {
          return;
        }
        liveInFlightRef.current = true;
        const request = sendDictationChunk(
          liveFetch,
          sessionId,
          liveSequenceRef.current,
          encodePcm16Base64(downsampleTo16k(chunk, capture.sampleRate)),
        )
          .then((result) => {
            if (token !== tokenRef.current) {
              return;
            }
            liveSequenceRef.current += 1;
            liveFinalsRef.current.push(...result.finals);
            livePartialRef.current = result.partial;
            onLiveDraftRef.current?.(
              composeDictationDraft(
                draftRef.current,
                liveFinalsRef.current,
                livePartialRef.current,
              ),
            );
          })
          .catch(() => {
            if (token !== tokenRef.current) {
              return;
            }
            liveSessionRef.current = null;
            liveFrameQueueRef.current = [];
            setError('liveDictationFailed');
            releaseCapture();
            updateStatus('idle');
            setElapsedSeconds(0);
            onTranscriptRef.current(liveFinalsRef.current.join(' '));
            onLiveDraftRef.current?.(null);
            liveStartedRef.current = false;
          })
          .finally(() => {
            liveInFlightRef.current = false;
          });
        liveRequestRef.current = request;
      }, 300);
    }
  }, [fetchFn, getEnv, releaseCapture, updateStatus]);

  const stop = useCallback(async () => {
    if (statusRef.current !== 'recording' || !captureRef.current) {
      return;
    }

    const { sampleRate } = captureRef.current;
    const liveSession = liveSessionRef.current;
    const merged = mergeChunks(chunksRef.current);
    chunksRef.current = [];
    releaseCapture();
    updateStatus('transcribing');

    if (liveSession) {
      const capturedSamples = downsampleTo16k(merged, sampleRate);
      if (capturedSamples.length < MIN_SAMPLES || peakLevelRef.current < SPEECH_LEVEL_THRESHOLD) {
        void postDictationAction(fetchFn ?? fetch, {
          action: 'cancel',
          sessionId: liveSession,
        }).catch(() => undefined);
        liveSessionRef.current = null;
        liveFinalsRef.current = [];
        livePartialRef.current = '';
        liveStartedRef.current = false;
        onLiveDraftRef.current?.(null);
        setIsLive(false);
        setError('noSpeech');
        setElapsedSeconds(0);
        updateStatus('idle');
        return;
      }
      liveFrameQueueRef.current =
        mergeChunks(liveFrameQueueRef.current).length > 0
          ? [mergeChunks(liveFrameQueueRef.current)]
          : [];
      try {
        await liveRequestRef.current;
        while (liveFrameQueueRef.current.length > 0) {
          const queued = mergeChunks(liveFrameQueueRef.current);
          const maxSamples = Math.max(1, Math.floor(sampleRate * liveChunkMaxSecondsRef.current));
          const chunk = queued.slice(0, maxSamples);
          const remaining = queued.slice(maxSamples);
          liveFrameQueueRef.current = remaining.length > 0 ? [remaining] : [];
          const result = await sendDictationChunk(
            fetchFn ?? fetch,
            liveSession,
            liveSequenceRef.current,
            encodePcm16Base64(downsampleTo16k(chunk, sampleRate)),
          );
          liveSequenceRef.current += 1;
          liveFinalsRef.current.push(...result.finals);
          livePartialRef.current = result.partial;
          onLiveDraftRef.current?.(
            composeDictationDraft(draftRef.current, liveFinalsRef.current, livePartialRef.current),
          );
        }
        const finalPhrases = await finishDictationSession(fetchFn ?? fetch, liveSession);
        const finalText = [...liveFinalsRef.current, ...finalPhrases].join(' ');
        if (finalText.trim()) {
          onTranscriptRef.current(finalText.trim());
        }
      } catch {
        setError('liveDictationFailed');
        if (liveFinalsRef.current.length > 0) {
          onTranscriptRef.current(liveFinalsRef.current.join(' '));
        }
      } finally {
        liveSessionRef.current = null;
        liveFrameQueueRef.current = [];
        liveFinalsRef.current = [];
        livePartialRef.current = '';
        liveStartedRef.current = false;
        onLiveDraftRef.current?.(null);
        setElapsedSeconds(0);
        updateStatus('idle');
      }
      return;
    }

    const samples = downsampleTo16k(merged, sampleRate);
    if (samples.length < MIN_SAMPLES || peakLevelRef.current < SPEECH_LEVEL_THRESHOLD) {
      setError('noSpeech');
      setElapsedSeconds(0);
      updateStatus('idle');
      return;
    }

    const token = tokenRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await (fetchFn ?? fetch)(TRANSCRIBE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audio: encodePcm16Base64(samples),
          sampleRate: TARGET_SAMPLE_RATE,
          ...(provider ? { provider } : {}),
          ...(provider && model ? { model } : {}),
        }),
        signal: controller.signal,
      });
      const body = (await response.json().catch(() => ({}))) as {
        text?: unknown;
        code?: unknown;
        engine?: unknown;
      };
      if (token !== tokenRef.current) {
        return;
      }
      if (!response.ok) {
        setIsLive(false);
        setError(
          mapTranscriptionError(response.status, typeof body.code === 'string' ? body.code : ''),
        );
      } else if (typeof body.text === 'string' && body.text.trim().length > 0) {
        setIsLive(false);
        const parsedEngine = transcriptionEngineSchema.safeParse(body.engine);
        if (parsedEngine.success) {
          setEngine(parsedEngine.data);
        }
        onTranscriptRef.current(body.text.trim());
      }
    } catch {
      if (token === tokenRef.current) {
        setIsLive(false);
        setError('transcriptionFailed');
      }
    } finally {
      if (token === tokenRef.current) {
        abortRef.current = null;
        setElapsedSeconds(0);
        updateStatus('idle');
      }
    }
  }, [fetchFn, model, provider, releaseCapture, updateStatus]);

  useEffect(() => {
    stopRef.current = stop;
  }, [stop]);

  const toggle = useCallback(() => {
    if (statusRef.current === 'recording') {
      void stop();
    } else if (statusRef.current === 'idle') {
      void start();
    }
  }, [start, stop]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => cancel, [cancel]);

  return {
    isSupported,
    status,
    level,
    elapsedSeconds,
    error,
    engine,
    isLive,
    start,
    stop,
    cancel,
    toggle,
    clearError,
  };
}
