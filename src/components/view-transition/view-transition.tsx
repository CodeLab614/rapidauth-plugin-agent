'use client';

import type * as React from 'react';
import { useRef } from 'react';
import { agentMessages } from '../../messages';
import { VIEW_TRANSITION_HOLD_PROGRESS } from './constants';
import { getActiveStep } from './helpers/get-active-step';
import { useOverlayMotion } from './hooks/use-overlay-motion';
import { useTransitionProgress } from './hooks/use-transition-progress';
import { LayoutSketch } from './subcomponents/layout-sketch';
import { TransitionSteps } from './subcomponents/transition-steps';
import type { ViewTransitionProps } from './types';

/**
 * Full-screen overlay shown while the dashboard view changes: a blueprint of
 * the target layout assembles itself, a progress bar with its percentage runs
 * for about five seconds, and a checklist names what is being prepared.
 */
export function ViewTransition({
  locale,
  target,
  settled,
  closing,
  onComplete,
  onClosed,
}: ViewTransitionProps): React.JSX.Element {
  const copy = agentMessages[locale].viewTransition;
  const scene = target === 'agent' ? copy.toAgent : copy.toDashboard;
  const steps = Object.values(scene.steps);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const { progress, durationMs, reducedMotion } = useTransitionProgress({ settled, onComplete });
  useOverlayMotion({ overlayRef, cardRef, closing, onClosed });

  const percent = Math.round(progress * 100);
  const complete = percent >= 100;
  const activeStep = getActiveStep(progress);
  const waiting = progress >= VIEW_TRANSITION_HOLD_PROGRESS && !settled;

  return (
    <div
      ref={overlayRef}
      role="status"
      aria-live="polite"
      aria-busy={!complete}
      aria-label={scene.title}
      className="fixed inset-0 z-[100] grid place-items-center bg-frame/85 p-4 backdrop-blur-md"
    >
      <div
        ref={cardRef}
        className="flex w-full max-w-[440px] flex-col gap-5 rounded-[18px] bg-sidebar p-5 text-card-foreground sm:p-6"
      >
        <div className="overflow-hidden rounded-[14px] bg-piece p-3">
          <LayoutSketch target={target} durationMs={durationMs} reducedMotion={reducedMotion} />
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[15px] font-medium">{scene.title}</p>
          <p className="text-sm text-muted-foreground">
            {waiting ? copy.finishing : scene.description}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="truncate">{steps[activeStep]}</span>
            <span className="tabular-nums">{percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={copy.progressLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1.5 overflow-hidden rounded-full bg-segmented"
          >
            <div
              className="h-full origin-left rounded-full bg-data-violet"
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>
        </div>

        <TransitionSteps steps={steps} activeStep={activeStep} complete={complete} />
      </div>
    </div>
  );
}
