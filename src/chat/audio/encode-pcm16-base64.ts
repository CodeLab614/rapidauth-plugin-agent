// Number of bytes converted per btoa call, keeping argument lists small and safe.
const BASE64_CHUNK_BYTES = 0x8000;

/**
 * Encodes Float32 samples as little-endian PCM16 and returns them as base64,
 * using chunked binary strings so large recordings do not overflow the stack.
 */
export function encodePcm16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);

  for (let index = 0; index < samples.length; index += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(index * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK_BYTES));
  }

  return btoa(binary);
}
