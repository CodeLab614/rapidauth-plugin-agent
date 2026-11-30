import { describe, expect, it } from 'vitest';
import { AUDIO_CAPABLE_PROVIDERS, pickTranscriptionKey } from './pick-transcription-key';

const keys = [
  { provider: 'anthropic' as const, defaultModel: 'claude' },
  { provider: 'openrouter' as const, defaultModel: 'or-model' },
  { provider: 'google' as const, defaultModel: 'gemini' },
];

describe('pickTranscriptionKey', () => {
  it('lists audio-capable providers in priority order without Anthropic', () => {
    expect(AUDIO_CAPABLE_PROVIDERS).toEqual(['openai', 'google', 'openrouter']);
  });

  it('prefers the requested audio-capable provider with the requested model', () => {
    const picked = pickTranscriptionKey(keys, { provider: 'openrouter', model: 'chosen' });
    expect(picked?.key.provider).toBe('openrouter');
    expect(picked?.model).toBe('chosen');
  });

  it('uses the key default model when no model is requested', () => {
    expect(pickTranscriptionKey(keys, { provider: 'google' })?.model).toBe('gemini');
  });

  it('falls back by priority when the requested provider is Anthropic, empty or not saved', () => {
    expect(pickTranscriptionKey(keys, { provider: 'anthropic', model: 'x' })?.key.provider).toBe(
      'google',
    );
    expect(pickTranscriptionKey(keys, { provider: '' })?.key.provider).toBe('google');
    expect(pickTranscriptionKey(keys, { provider: 'openai' })?.model).toBe('gemini');
    expect(pickTranscriptionKey(keys)?.key.provider).toBe('google');
  });

  it('returns null when only Anthropic or no key is saved', () => {
    expect(pickTranscriptionKey([keys[0]], { provider: 'anthropic' })).toBeNull();
    expect(pickTranscriptionKey([])).toBeNull();
  });
});
