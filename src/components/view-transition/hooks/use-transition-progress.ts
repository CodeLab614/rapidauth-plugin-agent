'use client';

import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import {
  VIEW_TRANSITION_DURATION_MS,
  VIEW_TRANSITION_FINISH_MS,
  VIEW_TRANSITION_HOLD_PROGRESS,
  VIEW_TRANSITION_REDUCED_DURATION_MS,
} from '../constants';

// Options of the progress hook.
interface UseTransitionProgressOptions {
  settled: boolean;
  onComplete: () => void;
}

// Progress state shared with the overlay and its sketch.
interface UseTransitionProgressResult {
  progress: number;
  durationMs: number;
  reducedMotion: boolean;
}

/**
 * Runs the transition progress from 0 to the hold point over the transition
 * length, waits there until the server confirms the new view, then finishes at
 * 100 % and reports completion once. Reduced motion shortens the whole run.
 */
export function useTransitionProgress({
  settled,
  onComplete,
}: UseTransitionProgressOptions): UseTransitionProgressResult {
  const reducedMotion = useReducedMotion();
  const durationMs = reducedMotion
    ? VIEW_TRANSITION_REDUCED_DURATION_MS
    : VIEW_TRANSITION_DURATION_MS;
  const [progress, setProgress] = useState(0);
  const [held, setHeld] = useState(false);
  const stateRef = useRef({ value: 0 });
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const state = stateRef.current;
    const tween = gsap.to(state, {
      value: VIEW_TRANSITION_HOLD_PROGRESS,
      duration: (durationMs * VIEW_TRANSITION_HOLD_PROGRESS) / 1000,
      ease: 'sine.inOut',
      onUpdate: () => setProgress(state.value),
      onComplete: () => setHeld(true),
    });
    return () => {
      tween.kill();
    };
  }, [durationMs]);

  useEffect(() => {
    if (!held || !settled) {
      return undefined;
    }
    const state = stateRef.current;
    const tween = gsap.to(state, {
      value: 1,
      duration: VIEW_TRANSITION_FINISH_MS / 1000,
      ease: 'power2.out',
      onUpdate: () => setProgress(state.value),
      onComplete: () => {
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current();
        }
      },
    });
    return () => {
      tween.kill();
    };
  }, [held, settled]);

  return { progress, durationMs, reducedMotion };
}
