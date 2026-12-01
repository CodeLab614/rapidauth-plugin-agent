import { z } from 'zod';

// Closed list of LLM providers supported by the v1 gateway contract.
export const AGENT_PROVIDERS = ['anthropic', 'openai', 'google', 'openrouter'] as const;

// Closed list of unified reasoning effort levels supported across providers.
export const REASONING_EFFORTS = ['auto', 'low', 'medium', 'high'] as const;

// Zod schema for unified reasoning effort levels.
export const reasoningEffortSchema = z.enum(REASONING_EFFORTS);

// Unified reasoning effort level forwarded to the gateway.
export type ReasoningEffort = z.infer<typeof reasoningEffortSchema>;

// Closed list of error codes returned by the v1 gateway endpoints.
export const GATEWAY_ERROR_CODES = [
  'INVALID_REQUEST',
  'UNAUTHORIZED',
  'DECRYPT_FAILED',
  'INVALID_KEY',
  'PROVIDER_UNAVAILABLE',
  'AUDIO_TOO_LONG',
  'TRANSCRIPTION_UNAVAILABLE',
  'DICTATION_SESSION_NOT_FOUND',
] as const;

// Maximum allowed character length for a plaintext provider API key.
export const MAX_API_KEY_LENGTH = 400;

// Time-to-live for temporary key verification trials (30 minutes).
export const KEY_TRIAL_TTL_MS = 30 * 60 * 1000;

// Matches a lowercase 64-character SHA-256 hex digest.
const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

// Matches any whitespace character inside a plaintext API key.
const WHITESPACE_PATTERN = /\s/;

// Zod schema for supported LLM provider identifiers.
export const agentProviderSchema = z.enum(AGENT_PROVIDERS);

// Supported LLM provider identifier.
export type AgentProvider = z.infer<typeof agentProviderSchema>;

// Zod schema for closed gateway error codes.
export const gatewayErrorCodeSchema = z.enum(GATEWAY_ERROR_CODES);

// Closed error code returned by gateway error responses.
export type GatewayErrorCode = z.infer<typeof gatewayErrorCodeSchema>;

// Zod schema for a model descriptor returned by provider key verification.
export const providerModelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
});

// Model descriptor returned by the gateway after verifying a provider key.
export type ProviderModel = z.infer<typeof providerModelSchema>;

// Zod schema for GET /v1/health responses.
export const gatewayHealthSchema = z.object({
  ok: z.literal(true),
  version: z.string().min(1),
  keyFingerprint: z.string().regex(SHA256_HEX_PATTERN),
});

// Validated response payload from GET /v1/health.
export type GatewayHealthResponse = z.infer<typeof gatewayHealthSchema>;

// Zod schema for successful POST /v1/keys/test responses.
export const gatewayKeyTestSuccessSchema = z.object({
  ok: z.literal(true),
  models: z.array(providerModelSchema),
});

// Validated success payload from POST /v1/keys/test.
export type GatewayKeyTestSuccessResponse = z.infer<typeof gatewayKeyTestSuccessSchema>;

// Zod schema for structured error responses returned by the gateway.
export const gatewayErrorSchema = z.object({
  ok: z.literal(false),
  code: gatewayErrorCodeSchema,
  message: z.string().min(1),
});

// Validated error payload from a gateway endpoint.
export type GatewayErrorResponse = z.infer<typeof gatewayErrorSchema>;

// Sample rate in hertz of the mono PCM16 audio sent to POST /v1/audio/transcriptions.
export const TRANSCRIPTION_SAMPLE_RATE = 16_000;

// Maximum audio duration in seconds accepted for one transcription request.
export const MAX_TRANSCRIPTION_SECONDS = 120;

// Closed list of engines the gateway reports for a finished transcription.
export const TRANSCRIPTION_ENGINES = ['openai', 'google', 'openrouter', 'local'] as const;

// Zod schema for the engine that transcribed a recording.
export const transcriptionEngineSchema = z.enum(TRANSCRIPTION_ENGINES);

// Engine that transcribed a recording: a provider the user connected or the local Whisper.
export type TranscriptionEngine = z.infer<typeof transcriptionEngineSchema>;

// Zod schema for successful POST /v1/audio/transcriptions responses.
export const gatewayTranscriptionSuccessSchema = z.object({
  ok: z.literal(true),
  text: z.string(),
  engine: transcriptionEngineSchema,
});

// Validated success payload from POST /v1/audio/transcriptions.
export type GatewayTranscriptionSuccessResponse = z.infer<typeof gatewayTranscriptionSuccessSchema>;

// Safe identifiers and context attached to one model generation in a chat turn.
export const chatTelemetryContextSchema = z.object({
  turnId: z.string().regex(/^[a-f0-9]{32}$/),
  sessionId: z.string().min(1).max(200),
  userId: z.string().regex(SHA256_HEX_PATTERN),
  pluginVersion: z.string().min(1),
  locale: z.enum(['en', 'es']),
  round: z.number().int().nonnegative(),
});

// Validated model-generation telemetry context.
export type ChatTelemetryContext = z.infer<typeof chatTelemetryContextSchema>;

// Closed outcomes reported for one tool call.
export const telemetryToolOutcomeSchema = z.enum([
  'executed',
  'failed',
  'confirmation_required',
  'card_opened',
  'not_allowed',
]);

// Closed outcomes reported when a user resolves a confirmation card.
export const telemetryConfirmationOutcomeSchema = z.enum([
  'confirmed',
  'cancelled',
  'failed',
  'expired',
]);

// One content-free tool measurement sent to the gateway.
export const telemetryToolEventSchema = z.object({
  type: z.literal('tool'),
  toolCallId: z.string().min(1).max(200),
  actionName: z.string().min(1).max(200),
  startedAt: z.string().datetime(),
  durationMs: z.number().finite().nonnegative(),
  outcome: telemetryToolOutcomeSchema,
  effect: z.enum(['read', 'write']).optional(),
});

// One content-free confirmation decision sent to the gateway.
export const telemetryConfirmationEventSchema = z.object({
  type: z.literal('confirmation'),
  toolCallId: z.string().min(1).max(200),
  actionName: z.string().min(1).max(200),
  outcome: telemetryConfirmationOutcomeSchema,
  decidedAt: z.string().datetime(),
});

// Summary of the elapsed chat turn and its tool activity.
export const telemetryTurnEventSchema = z.object({
  type: z.literal('turn'),
  totalMs: z.number().finite().nonnegative(),
  rounds: z.number().int().nonnegative(),
  toolCalls: z.number().int().nonnegative(),
  aborted: z.boolean(),
  errorCode: z.string().min(1).max(100).optional(),
  firstTextMs: z.number().int().nonnegative().optional(),
});

// Any event accepted by POST /v1/telemetry/events.
export const telemetryEventSchema = z.discriminatedUnion('type', [
  telemetryToolEventSchema,
  telemetryConfirmationEventSchema,
  telemetryTurnEventSchema,
]);

// Validated content-free turn, tool, or confirmation telemetry event.
export type TelemetryEvent = z.infer<typeof telemetryEventSchema>;

// Request body accepted by POST /v1/telemetry/events.
export const telemetryEventsRequestSchema = z.object({
  turnId: z.string().regex(/^[a-f0-9]{32}$/),
  sessionId: z.string().min(1).max(200),
  userId: z.string().regex(SHA256_HEX_PATTERN),
  events: z.array(telemetryEventSchema).min(1).max(50),
});

// Validated event batch sent to the gateway.
export type TelemetryEventsRequest = z.infer<typeof telemetryEventsRequestSchema>;

// Request body accepted by POST /v1/telemetry/scores.
export const telemetryScoreRequestSchema = z.object({
  turnId: z.string().regex(/^[a-f0-9]{32}$/),
  sessionId: z.string().min(1).max(200),
  userId: z.string().regex(SHA256_HEX_PATTERN),
  name: z.literal('user-feedback'),
  value: z.union([z.literal(1), z.literal(-1)]),
  comment: z.string().max(500).optional(),
});

// Validated score submission sent to the gateway.
export type TelemetryScoreRequest = z.infer<typeof telemetryScoreRequestSchema>;

// Zod schema for plaintext provider API keys before client-side RSA-OAEP encryption.
export const plaintextApiKeySchema = z
  .string()
  .min(1, 'API key must not be empty')
  .max(MAX_API_KEY_LENGTH, `API key must not exceed ${MAX_API_KEY_LENGTH} characters`)
  .refine((value) => !WHITESPACE_PATTERN.test(value), {
    message: 'API key must not contain whitespace',
  });

/**
 * Extracts the last four characters of a provider API key for safe display
 * without exposing the rest of the secret.
 */
export function extractApiKeyLast4(apiKey: string): string {
  return apiKey.slice(-4);
}
