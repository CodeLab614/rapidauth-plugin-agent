'use client';

import { useLayoutEffect } from 'react';
import type * as React from 'react';
import { gsap } from 'gsap';

// Options of the sketch timeline.
interface UseSketchMotionOptions {
  svgRef: React.RefObject<SVGSVGElement | null>;
  durationMs: number;
  reducedMotion: boolean;
}

/**
 * Assembles the layout sketch like a blueprint over the transition length: the
 * violet outlines draw first, the surfaces fill in layer by layer while a scan
 * line sweeps across, then the details, lines and accents appear and the
 * outlines fade. The markup already holds the final state, so reduced motion
 * simply shows it without animating.
 */
export function useSketchMotion({
  svgRef,
  durationMs,
  reducedMotion,
}: UseSketchMotionOptions): void {
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || reducedMotion) {
      return undefined;
    }
    const d = durationMs / 1000;
    const ctx = gsap.context(() => {
      const select = gsap.utils.selector(svg);
      gsap
        .timeline({ defaults: { ease: 'power2.out' } })
        .fromTo(
          select('[data-sketch="outline"]'),
          { strokeDashoffset: 1, opacity: 1 },
          { strokeDashoffset: 0, duration: d * 0.26, stagger: d * 0.018, ease: 'power1.inOut' },
          0,
        )
        .from(
          select('[data-sketch="block"]'),
          {
            opacity: 0,
            scale: 0.94,
            transformOrigin: '50% 50%',
            duration: d * 0.14,
            stagger: d * 0.035,
          },
          d * 0.18,
        )
        .fromTo(
          select('[data-sketch="scan"]'),
          { x: -60, opacity: 0 },
          { x: 360, opacity: 1, duration: d * 0.4, ease: 'none' },
          d * 0.26,
        )
        .from(
          select('[data-sketch="detail"]'),
          { opacity: 0, y: 3, duration: d * 0.09, stagger: d * 0.012 },
          d * 0.42,
        )
        .fromTo(
          select('[data-sketch="line"]'),
          { strokeDashoffset: 1 },
          { strokeDashoffset: 0, duration: d * 0.22, stagger: d * 0.04, ease: 'power2.inOut' },
          d * 0.56,
        )
        .from(
          select('[data-sketch="accent"]'),
          {
            opacity: 0,
            scale: 0.5,
            transformOrigin: '50% 50%',
            duration: d * 0.1,
            stagger: d * 0.035,
            ease: 'back.out(2.2)',
          },
          d * 0.64,
        )
        .to(select('[data-sketch="scan"]'), { opacity: 0, duration: d * 0.06 }, d * 0.66)
        .to(select('[data-sketch="outline"]'), { opacity: 0, duration: d * 0.14 }, d * 0.8);
    }, svg);
    return () => {
      ctx.revert();
    };
  }, [svgRef, durationMs, reducedMotion]);
}
