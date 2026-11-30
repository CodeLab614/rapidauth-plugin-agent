import { describe, expect, it } from 'vitest';
import { getActiveStep } from './get-active-step';

describe('getActiveStep', () => {
  it.each([
    [0, 0],
    [0.19, 0],
    [0.2, 1],
    [0.44, 1],
    [0.45, 2],
    [0.7, 3],
    [0.99, 3],
    [1, 4],
  ])('maps progress %f to step %i', (progress, step) => {
    expect(getActiveStep(progress)).toBe(step);
  });

  it('accepts custom thresholds', () => {
    expect(getActiveStep(0.6, [0, 0.5])).toBe(1);
  });
});
