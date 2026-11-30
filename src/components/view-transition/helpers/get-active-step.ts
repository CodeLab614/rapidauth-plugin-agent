import { VIEW_TRANSITION_STEP_THRESHOLDS } from '../constants';

/**
 * Returns the index of the step that is running for a progress between 0 and 1,
 * so the step list marks earlier steps as done and the current one as active.
 */
export function getActiveStep(
  progress: number,
  thresholds: readonly number[] = VIEW_TRANSITION_STEP_THRESHOLDS,
): number {
  let active = 0;
  thresholds.forEach((threshold, index) => {
    if (progress >= threshold) {
      active = index;
    }
  });
  return active;
}
