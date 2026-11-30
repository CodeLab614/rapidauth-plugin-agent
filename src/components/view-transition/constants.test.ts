import { describe, expect, it } from 'vitest';
import {
  SKETCH_MUTED,
  SKETCH_STRONG,
  VIEW_TRANSITION_DURATION_MS,
  VIEW_TRANSITION_FADE_MS,
  VIEW_TRANSITION_FINISH_MS,
  VIEW_TRANSITION_HOLD_PROGRESS,
  VIEW_TRANSITION_REDUCED_DURATION_MS,
  VIEW_TRANSITION_SETTLE_MS,
  VIEW_TRANSITION_STEP_THRESHOLDS,
} from './constants';

describe('view-transition/constants', () => {
  it('keeps the timings consistent', () => {
    expect(VIEW_TRANSITION_DURATION_MS).toBe(5000);
    expect(VIEW_TRANSITION_REDUCED_DURATION_MS).toBeLessThan(VIEW_TRANSITION_DURATION_MS);
    expect(VIEW_TRANSITION_HOLD_PROGRESS).toBeGreaterThan(0);
    expect(VIEW_TRANSITION_HOLD_PROGRESS).toBeLessThan(1);
    expect(VIEW_TRANSITION_FINISH_MS).toBeGreaterThan(0);
    expect(VIEW_TRANSITION_FADE_MS).toBeGreaterThan(0);
    expect(VIEW_TRANSITION_SETTLE_MS).toBeGreaterThan(0);
  });

  it('defines five ascending step thresholds ending at 1', () => {
    expect(VIEW_TRANSITION_STEP_THRESHOLDS).toHaveLength(5);
    expect([...VIEW_TRANSITION_STEP_THRESHOLDS]).toEqual(
      [...VIEW_TRANSITION_STEP_THRESHOLDS].sort((a, b) => a - b),
    );
    expect(VIEW_TRANSITION_STEP_THRESHOLDS[4]).toBe(1);
  });

  it('uses design tokens for the sketch tones', () => {
    expect(SKETCH_MUTED).toBe('var(--muted-foreground)');
    expect(SKETCH_STRONG).toBe('var(--foreground)');
  });
});
