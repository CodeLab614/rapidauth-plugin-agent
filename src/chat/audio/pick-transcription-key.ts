import type { AgentProvider } from '../../gateway/contract';

// Providers whose models can hear audio, in fallback priority order. Anthropic has no audio API.
export const AUDIO_CAPABLE_PROVIDERS = ['openai', 'google', 'openrouter'] as const;

// Provider able to transcribe audio.
export type AudioCapableProvider = (typeof AUDIO_CAPABLE_PROVIDERS)[number];

// Minimal shape of a saved provider key the picker needs.
export interface TranscriptionKeyCandidate {
  provider: AgentProvider;
  defaultModel?: string;
}

// Current chat selection used as the preferred transcription provider and model.
export interface TranscriptionPreference {
  provider?: AgentProvider | '';
  model?: string;
}

// Key chosen for transcription and the model to ask it for.
export interface PickedTranscriptionKey<T extends TranscriptionKeyCandidate> {
  key: T;
  model: string | undefined;
}

/**
 * Tells whether a provider can transcribe audio.
 */
function isAudioCapable(provider: AgentProvider): provider is AudioCapableProvider {
  return (AUDIO_CAPABLE_PROVIDERS as readonly string[]).includes(provider);
}

/**
 * Chooses which saved key transcribes a recording: the requested provider when
 * it is audio-capable and saved (with the requested model), otherwise the first
 * saved audio-capable key in priority order with its default model, otherwise
 * null so the gateway uses local Whisper.
 */
export function pickTranscriptionKey<T extends TranscriptionKeyCandidate>(
  keys: readonly T[],
  preference: TranscriptionPreference = {},
): PickedTranscriptionKey<T> | null {
  const requested = preference.provider;
  if (requested && isAudioCapable(requested)) {
    const key = keys.find((candidate) => candidate.provider === requested);
    if (key) {
      return { key, model: preference.model || key.defaultModel };
    }
  }

  for (const provider of AUDIO_CAPABLE_PROVIDERS) {
    const key = keys.find((candidate) => candidate.provider === provider);
    if (key) {
      return { key, model: key.defaultModel };
    }
  }

  return null;
}
