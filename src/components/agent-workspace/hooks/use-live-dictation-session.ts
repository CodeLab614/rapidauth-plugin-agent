'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { composeDictationDraft } from '../../../chat/audio/compose-dictation-draft';
import { downsampleTo16k } from '../../../chat/audio/downsample-to-16k';
import { encodePcm16Base64 } from '../../../chat/audio/encode-pcm16-base64';
import { finishDictationSession } from '../../../chat/audio/finish-dictation-session';
import { mergeChunks } from '../../../chat/audio/merge-chunks';
import { postDictationAction } from '../../../chat/audio/post-dictation-action';
import { sendDictationChunk } from '../../../chat/audio/send-dictation-chunk';

// Interval between live transcript chunk requests.
const LIVE_CHUNK_INTERVAL_MS = 300;

// Current draft and preview callback accepted by the live session hook.
interface UseLiveDictationSessionOptions {
  draft: string;
  onDraft?: (text: string | null) => void;
  fetchFn?: typeof fetch;
  onFailure?: (fallbackText: string) => void;
}

// Controls exposed by the live transcript session hook.
interface UseLiveDictationSessionResult {
  start: (sessionId: string, chunkMaxSeconds: number, sampleRate: number) => void;
  enqueue: (frame: Float32Array) => void;
  isActive: () => boolean;
  finish: () => Promise<{ text: string; failed: boolean }>;
  cancel: () => void;
  clear: () => void;
}

/** Owns the remote live dictation session, ordered chunk queue, and transcript preview. */
export function useLiveDictationSession({
  draft,
  onDraft,
  fetchFn,
  onFailure,
}: UseLiveDictationSessionOptions): UseLiveDictationSessionResult {
  const sessionRef = useRef<string | null>(null);
  const queueRef = useRef<Float32Array[]>([]);
  const finalsRef = useRef<string[]>([]);
  const partialRef = useRef('');
  const sequenceRef = useRef(0);
  const inFlightRef = useRef(false);
  const requestRef = useRef<Promise<void> | null>(null);
  const chunkMaxSecondsRef = useRef(2);
  const sampleRateRef = useRef(16_000);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const draftRef = useRef(draft);
  const onDraftRef = useRef(onDraft);
  const onFailureRef = useRef(onFailure);

  useEffect(() => {
    draftRef.current = draft;
    onDraftRef.current = onDraft;
    onFailureRef.current = onFailure;
  }, [draft, onDraft, onFailure]);

  const stopInterval = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const clear = useCallback(() => {
    stopInterval();
    sessionRef.current = null;
    queueRef.current = [];
    finalsRef.current = [];
    partialRef.current = '';
    sequenceRef.current = 0;
    inFlightRef.current = false;
    requestRef.current = null;
  }, [stopInterval]);

  const start = useCallback(
    (sessionId: string, chunkMaxSeconds: number, sampleRate: number) => {
      stopInterval();
      sessionRef.current = sessionId;
      finalsRef.current = [];
      partialRef.current = '';
      sequenceRef.current = 0;
      inFlightRef.current = false;
      requestRef.current = null;
      chunkMaxSecondsRef.current = chunkMaxSeconds;
      sampleRateRef.current = sampleRate;
      onDraftRef.current?.(composeDictationDraft(draftRef.current, [], ''));
      intervalRef.current = setInterval(() => {
        if (inFlightRef.current || queueRef.current.length === 0) {
          return;
        }
        const merged = mergeChunks(queueRef.current);
        const maxSamples = Math.max(1, Math.floor(sampleRate * chunkMaxSecondsRef.current));
        const chunk = merged.slice(0, maxSamples);
        const remaining = merged.slice(maxSamples);
        queueRef.current = remaining.length > 0 ? [remaining] : [];
        inFlightRef.current = true;
        const request = sendDictationChunk(
          fetchFn ?? fetch,
          sessionId,
          sequenceRef.current,
          encodePcm16Base64(downsampleTo16k(chunk, sampleRate)),
        )
          .then((result) => {
            if (sessionRef.current !== sessionId) {
              return;
            }
            sequenceRef.current += 1;
            finalsRef.current.push(...result.finals);
            partialRef.current = result.partial;
            onDraftRef.current?.(
              composeDictationDraft(draftRef.current, finalsRef.current, partialRef.current),
            );
          })
          .catch(() => {
            if (sessionRef.current !== sessionId) {
              return;
            }
            const fallbackText = finalsRef.current.join(' ');
            clear();
            onFailureRef.current?.(fallbackText);
            onDraftRef.current?.(null);
          })
          .finally(() => {
            inFlightRef.current = false;
          });
        requestRef.current = request;
      }, LIVE_CHUNK_INTERVAL_MS);
    },
    [clear, fetchFn, stopInterval],
  );

  const enqueue = useCallback((frame: Float32Array) => {
    queueRef.current.push(frame);
  }, []);

  const isActive = useCallback(() => sessionRef.current !== null, []);

  const finish = useCallback(async (): Promise<{ text: string; failed: boolean }> => {
    const sessionId = sessionRef.current;
    if (!sessionId) {
      return { text: '', failed: false };
    }
    stopInterval();
    let failed = false;
    try {
      await requestRef.current;
      while (queueRef.current.length > 0 && sessionRef.current === sessionId) {
        const merged = mergeChunks(queueRef.current);
        const maxSamples = Math.max(
          1,
          Math.floor(sampleRateRef.current * chunkMaxSecondsRef.current),
        );
        const chunk = merged.slice(0, maxSamples);
        const remaining = merged.slice(maxSamples);
        queueRef.current = remaining.length > 0 ? [remaining] : [];
        const result = await sendDictationChunk(
          fetchFn ?? fetch,
          sessionId,
          sequenceRef.current,
          encodePcm16Base64(downsampleTo16k(chunk, sampleRateRef.current)),
        );
        sequenceRef.current += 1;
        finalsRef.current.push(...result.finals);
        partialRef.current = result.partial;
        onDraftRef.current?.(
          composeDictationDraft(draftRef.current, finalsRef.current, partialRef.current),
        );
      }
      const finalPhrases = await finishDictationSession(fetchFn ?? fetch, sessionId);
      return { text: [...finalsRef.current, ...finalPhrases].join(' ').trim(), failed };
    } catch {
      failed = true;
      return { text: finalsRef.current.join(' '), failed };
    } finally {
      clear();
      onDraftRef.current?.(null);
    }
  }, [clear, fetchFn, stopInterval]);

  const cancel = useCallback(() => {
    const sessionId = sessionRef.current;
    clear();
    if (sessionId) {
      void postDictationAction(fetchFn ?? fetch, { action: 'cancel', sessionId }).catch(
        () => undefined,
      );
      onDraftRef.current?.(null);
    }
  }, [clear, fetchFn]);

  useEffect(() => cancel, [cancel]);

  return useMemo(
    () => ({ start, enqueue, isActive, finish, cancel, clear }),
    [start, enqueue, isActive, finish, cancel, clear],
  );
}
