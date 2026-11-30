import { describe, expect, it } from 'vitest';
import { downsampleTo16k } from './downsample-to-16k';

describe('downsampleTo16k', () => {
  it('returns the input when the rates match or the input is empty', () => {
    const input = new Float32Array([0.1, 0.2]);
    expect(downsampleTo16k(input, 16_000)).toBe(input);
    const empty = new Float32Array(0);
    expect(downsampleTo16k(empty, 48_000)).toBe(empty);
  });

  it('downsamples 48 kHz to a third of the samples with linear interpolation', () => {
    const input = new Float32Array([0, 1, 2, 3, 4, 5]);
    const output = downsampleTo16k(input, 48_000);
    expect(Array.from(output)).toEqual([0, 3]);
  });

  it('interpolates between samples for non-integer ratios', () => {
    const input = new Float32Array([0, 1, 2, 3]);
    const output = downsampleTo16k(input, 24_000);
    expect(output.length).toBe(2);
    expect(output[0]).toBeCloseTo(0);
    expect(output[1]).toBeCloseTo(1.5);
  });

  it('upsamples when the input rate is lower and honors a custom output rate', () => {
    const output = downsampleTo16k(new Float32Array([0, 2]), 8_000, 16_000);
    expect(output.length).toBe(4);
    expect(output[1]).toBeCloseTo(1);
  });
});
