import { describe, expect, it } from 'vitest';
import { computeRmsLevel } from './compute-rms-level';

describe('computeRmsLevel', () => {
  it('returns 0 for empty and silent input', () => {
    expect(computeRmsLevel(new Float32Array(0))).toBe(0);
    expect(computeRmsLevel(new Float32Array(10))).toBe(0);
  });

  it('scales the RMS value and caps it at 1', () => {
    expect(computeRmsLevel(new Float32Array([0.1, -0.1, 0.1, -0.1]))).toBeCloseTo(0.4);
    expect(computeRmsLevel(new Float32Array([1, -1]))).toBe(1);
  });
});
