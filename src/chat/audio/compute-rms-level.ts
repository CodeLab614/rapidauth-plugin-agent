// Gain applied to the raw RMS so ordinary speech fills most of the 0-1 range.
const LEVEL_GAIN = 4;

/**
 * Computes a 0-1 loudness level from Float32 samples using the RMS value,
 * scaled so normal speech produces a visible level.
 */
export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) {
    return 0;
  }

  let sum = 0;
  for (const sample of samples) {
    sum += sample * sample;
  }

  return Math.min(1, Math.sqrt(sum / samples.length) * LEVEL_GAIN);
}
