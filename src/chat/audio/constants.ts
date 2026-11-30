// Sample rate in hertz of the mono audio sent to the transcription endpoint.
export const TARGET_SAMPLE_RATE = 16_000;

// Maximum recording length in seconds before dictation stops automatically.
export const MAX_DICTATION_SECONDS = 120;

// Name under which the capture AudioWorklet processor is registered.
export const CAPTURE_PROCESSOR_NAME = 'rapidauth-agent-capture';

// Path of the plugin API route that transcribes recorded audio.
export const TRANSCRIBE_ENDPOINT = '/api/extensions/agent/transcribe';

// Path of the live dictation session API route.
export const DICTATION_ENDPOINT = '/api/extensions/agent/dictation';
