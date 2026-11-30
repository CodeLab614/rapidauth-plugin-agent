import { describe, expect, it } from 'vitest';
import { encodePcm16Base64 } from './encode-pcm16-base64';

/** Decodes base64 PCM16 little-endian back to integers for assertions. */
function decode(base64: string): number[] {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  return Array.from({ length: bytes.length / 2 }, (_, index) => view.getInt16(index * 2, true));
}

describe('encodePcm16Base64', () => {
  it('encodes and clamps samples as little-endian PCM16', () => {
    const encoded = encodePcm16Base64(new Float32Array([0, 1, -1, 2, -2, 0.5]));
    expect(decode(encoded)).toEqual([0, 32767, -32768, 32767, -32768, 16383]);
  });

  it('returns an empty string for no samples', () => {
    expect(encodePcm16Base64(new Float32Array(0))).toBe('');
  });

  it('handles recordings larger than one conversion chunk', () => {
    const samples = new Float32Array(40_000).fill(0.25);
    const decoded = decode(encodePcm16Base64(samples));
    expect(decoded).toHaveLength(40_000);
    expect(decoded[39_999]).toBe(8191);
  });
});
