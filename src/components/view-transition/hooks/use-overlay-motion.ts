'use client';

import { useEffect, useLayoutEffect } from 'react';
import type * as React from 'react';
import { gsap } from 'gsap';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { VIEW_TRANSITION_FADE_MS } from '../constants';

// Elements and lifecycle flags the overlay motion works with.
interface UseOverlayMotionOptions {
  overlayRef: React.RefObject<HTMLDivElement | null>;
  cardRef: React.RefObject<HTMLDivElement | null>;
  closing: boolean;
  onClosed: () => void;
}

/**
 * Fades the overlay in and lifts its card on mount, and fades both out when the
 * caller closes it before telling it to unmount. With reduced motion the overlay
 * appears and leaves at once.
 */
export function useOverlayMotion({
  overlayRef,
  cardRef,
  closing,
  onClosed,
}: UseOverlayMotionOptions): void {
  const reducedMotion = useReducedMotion();

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const card = cardRef.current;
    if (!overlay || !card || reducedMotion) {
      return undefined;
    }
    const seconds = VIEW_TRANSITION_FADE_MS / 1000;
    const ctx = gsap.context(() => {
      gsap.from(overlay, { autoAlpha: 0, duration: seconds, ease: 'power1.out' });
      gsap.from(card, {
        y: 14,
        scale: 0.98,
        autoAlpha: 0,
        duration: seconds * 1.6,
        ease: 'power3.out',
      });
    }, overlay);
    return () => {
      ctx.revert();
    };
  }, [overlayRef, cardRef, reducedMotion]);

  useEffect(() => {
    if (!closing) {
      return undefined;
    }
    const overlay = overlayRef.current;
    if (!overlay || reducedMotion) {
      onClosed();
      return undefined;
    }
    const tween = gsap.to(overlay, {
      autoAlpha: 0,
      duration: VIEW_TRANSITION_FADE_MS / 1000,
      ease: 'power1.in',
      onComplete: onClosed,
    });
    return () => {
      tween.kill();
    };
  }, [closing, overlayRef, reducedMotion, onClosed]);
}
