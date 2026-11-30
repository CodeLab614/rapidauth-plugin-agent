import { describe, expect, it } from 'vitest';
import { mergeChunks } from './merge-chunks';

describe('mergeChunks', () => {
  it('concatenates chunks in order', () => {
    const merged = mergeChunks([new Float32Array([1, 2]), new Float32Array([3])]);
    expect(Array.from(merged)).toEqual([1, 2, 3]);
  });

  it('returns an empty buffer for no chunks', () => {
    expect(mergeChunks([]).length).toBe(0);
  });
});
