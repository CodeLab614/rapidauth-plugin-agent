import { TARGET_SAMPLE_RATE } from './constants';

/**
 * Resamples mono Float32 audio to the target rate with linear interpolation,
 * because forcing a 16 kHz AudioContext makes some macOS microphones silent.
 */
export function downsampleTo16k(
  input: Float32Array,
  inputRate: number,
  outputRate: number = TARGET_SAMPLE_RATE,
): Float32Array {
  if (inputRate === outputRate || input.length === 0) {
    return input;
  }

  const ratio = inputRate / outputRate;
  const outputLength = Math.floor(input.length / ratio);
  const output = new Float32Array(outputLength);

  for (let index = 0; index < outputLength; index += 1) {
    const position = index * ratio;
    const lower = Math.floor(position);
    const upper = Math.min(lower + 1, input.length - 1);
    const fraction = position - lower;
    output[index] = input[lower] * (1 - fraction) + input[upper] * fraction;
  }

  return output;
}
