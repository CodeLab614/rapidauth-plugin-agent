'use client';

import type * as React from 'react';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

// Props of the checklist that follows the transition progress.
export interface TransitionStepsProps {
  steps: readonly string[];
  activeStep: number;
  complete: boolean;
}

/**
 * Lists the transition steps: finished steps carry a teal check, the running
 * one a violet spinner, and the pending ones a muted dot, so the person sees
 * what is being prepared while the view changes.
 */
export function TransitionSteps({
  steps,
  activeStep,
  complete,
}: TransitionStepsProps): React.JSX.Element {
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((step, index) => {
        const done = complete || index < activeStep;
        const running = !done && index === activeStep;
        return (
          <li
            key={step}
            aria-current={running ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2.5 text-sm transition-colors duration-300',
              done && 'text-muted-foreground',
              running && 'text-foreground',
              !done && !running && 'text-muted-foreground/50',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'grid size-5 shrink-0 place-items-center rounded-full transition-colors duration-300',
                done && 'bg-data-teal/15 text-data-teal',
                running && 'bg-data-violet/12 text-data-violet',
                !done && !running && 'bg-segmented',
              )}
            >
              {done ? <Check strokeWidth={2} className="size-3" /> : null}
              {running ? <Loader2 strokeWidth={2} className="size-3 animate-spin" /> : null}
              {!done && !running ? (
                <span className="size-1 rounded-full bg-muted-foreground/40" />
              ) : null}
            </span>
            <span className="truncate">{step}</span>
          </li>
        );
      })}
    </ol>
  );
}
