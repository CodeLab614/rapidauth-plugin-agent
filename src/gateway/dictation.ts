import { z } from 'zod';
import type { GatewayConfig } from './config';
import { gatewayErrorSchema, TRANSCRIPTION_SAMPLE_RATE } from './contract';
import type { GatewayErrorCode } from './contract';
import type { GatewayFetchOptions } from './client';

// Timeout in milliseconds for each live dictation session request.
export const DICTATION_TIMEOUT_MS = 12_000;

// Successful response for starting a live dictation session.
const startSuccessSchema = z.object({
  ok: z.literal(true),
  sessionId: z.string().min(1).max(128),
  engine: z.literal('parakeet'),
  maxSeconds: z.literal(120),
  chunkMaxSeconds: z.literal(2),
});

// Successful response for sending one audio chunk.
const chunkSuccessSchema = z.object({
  ok: z.literal(true),
  seq: z.number().int().nonnegative(),
  partial: z.string(),
  finals: z.array(z.string()),
});

// Successful response for finishing a live dictation session.
const finishSuccessSchema = z.object({
  ok: z.literal(true),
  finals: z.array(z.string()),
  text: z.string(),
});

// Successful response for cancelling a live dictation session.
const cancelSuccessSchema = z.object({ ok: z.literal(true) });

// Error codes returned by the gateway session endpoints or transport.
export type GatewayDictationErrorCode = GatewayErrorCode | 'LIVE_DICTATION_UNAVAILABLE';

// Result returned when starting a gateway dictation session.
export type GatewayDictationStartResult =
  | { ok: true; sessionId: string; maxSeconds: number; chunkMaxSeconds: number }
  | { ok: false; code: GatewayDictationErrorCode };

// Result returned when sending an audio chunk to the gateway.
export type GatewayDictationChunkResult =
  | { ok: true; seq: number; partial: string; finals: string[] }
  | { ok: false; code: GatewayDictationErrorCode };

// Result returned when finishing a gateway dictation session.
export type GatewayDictationFinishResult =
  { ok: true; finals: string[]; text: string } | { ok: false; code: GatewayDictationErrorCode };

// Result returned when cancelling a gateway dictation session.
export type GatewayDictationCancelResult =
  { ok: true } | { ok: false; code: GatewayDictationErrorCode };

// Request input for one call to a session endpoint.
interface SessionRequest {
  path: string;
  body: Record<string, string | number>;
}

/**
 * Sends one authenticated session request and validates its success or error body.
 */
async function sendSessionRequest<T>(
  config: GatewayConfig,
  request: SessionRequest,
  schema: z.ZodType<T>,
  expectedStatus: number,
  options?: GatewayFetchOptions,
  startRequest = false,
): Promise<{ ok: true; data: T } | { ok: false; code: GatewayDictationErrorCode }> {
  const fetchFn = options?.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchFn(`${config.baseUrl}${request.path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(options?.timeoutMs ?? DICTATION_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' };
  }

  if (startRequest && response.status === 404) {
    return { ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' };
  }
  if (response.status === 503) {
    return { ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' };
  }

  if (response.status === expectedStatus) {
    const parsed = schema.safeParse(body);
    return parsed.success
      ? { ok: true, data: parsed.data }
      : { ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' };
  }

  const error = gatewayErrorSchema.safeParse(body);
  return error.success
    ? { ok: false, code: error.data.code }
    : { ok: false, code: 'LIVE_DICTATION_UNAVAILABLE' };
}

/**
 * Starts a gateway dictation session for the authenticated RapidAuth user.
 */
export async function startDictationSession(
  config: GatewayConfig,
  subject: string,
  options?: GatewayFetchOptions,
): Promise<GatewayDictationStartResult> {
  const result = await sendSessionRequest(
    config,
    {
      path: '/v1/audio/dictation/sessions',
      body: { subject, sampleRate: TRANSCRIPTION_SAMPLE_RATE },
    },
    startSuccessSchema,
    201,
    options,
    true,
  );
  return result.ok
    ? {
        ok: true,
        sessionId: result.data.sessionId,
        maxSeconds: result.data.maxSeconds,
        chunkMaxSeconds: result.data.chunkMaxSeconds,
      }
    : result;
}

/**
 * Sends an ordered PCM16 base64 audio chunk to a live gateway session.
 */
export async function chunkDictationSession(
  config: GatewayConfig,
  sessionId: string,
  subject: string,
  seq: number,
  audio: string,
  options?: GatewayFetchOptions,
): Promise<GatewayDictationChunkResult> {
  const result = await sendSessionRequest(
    config,
    {
      path: `/v1/audio/dictation/sessions/${encodeURIComponent(sessionId)}/chunks`,
      body: { subject, seq, audio },
    },
    chunkSuccessSchema,
    200,
    options,
  );
  return result.ok ? result.data : result;
}

/**
 * Finishes a live gateway session and returns its final transcript.
 */
export async function finishDictationSession(
  config: GatewayConfig,
  sessionId: string,
  subject: string,
  options?: GatewayFetchOptions,
): Promise<GatewayDictationFinishResult> {
  const result = await sendSessionRequest(
    config,
    {
      path: `/v1/audio/dictation/sessions/${encodeURIComponent(sessionId)}/finish`,
      body: { subject },
    },
    finishSuccessSchema,
    200,
    options,
  );
  return result.ok ? result.data : result;
}

/**
 * Cancels a live gateway session without transcribing its buffered audio.
 */
export async function cancelDictationSession(
  config: GatewayConfig,
  sessionId: string,
  subject: string,
  options?: GatewayFetchOptions,
): Promise<GatewayDictationCancelResult> {
  const result = await sendSessionRequest(
    config,
    {
      path: `/v1/audio/dictation/sessions/${encodeURIComponent(sessionId)}/cancel`,
      body: { subject },
    },
    cancelSuccessSchema,
    200,
    options,
  );
  return result.ok ? result.data : result;
}
