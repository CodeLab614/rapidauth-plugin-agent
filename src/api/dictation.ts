import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { reportError } from '@/lib/report-error';
import { readGatewayConfig } from '../gateway/config';
import {
  cancelDictationSession,
  chunkDictationSession,
  finishDictationSession,
  startDictationSession,
} from '../gateway/dictation';
import type { GatewayDictationErrorCode } from '../gateway/dictation';

// Cache policy for all live dictation endpoint responses.
const NO_STORE_HEADER = 'private, no-store';

// Maximum base64 length for two seconds of mono PCM16 audio at 16 kHz.
const MAX_CHUNK_BASE64_LENGTH = Math.ceil((2 * 16_000 * 2) / 3) * 4;

// Maximum UTF-8 request body size, including JSON fields and quoting.
const MAX_BODY_BYTES = 100_000;

// Matches standard base64 with optional padding.
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

// Session identifier schema shared by all non-start actions.
const sessionIdSchema = z.string().trim().min(1).max(128);

// Discriminated request schema for live dictation actions.
const dictationRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start') }).strict(),
  z
    .object({
      action: z.literal('chunk'),
      sessionId: sessionIdSchema,
      seq: z.number().int().nonnegative(),
      audio: z.string().min(4).max(MAX_CHUNK_BASE64_LENGTH).regex(BASE64_PATTERN),
    })
    .strict(),
  z.object({ action: z.literal('finish'), sessionId: sessionIdSchema }).strict(),
  z.object({ action: z.literal('cancel'), sessionId: sessionIdSchema }).strict(),
]);

// HTTP status and safe plugin error code for gateway failures.
const GATEWAY_ERROR_RESPONSE: Record<GatewayDictationErrorCode, { status: number; code: string }> =
  {
    INVALID_REQUEST: { status: 400, code: 'INVALID_REQUEST' },
    UNAUTHORIZED: { status: 502, code: 'UNAUTHORIZED' },
    DECRYPT_FAILED: { status: 503, code: 'LIVE_DICTATION_UNAVAILABLE' },
    INVALID_KEY: { status: 503, code: 'LIVE_DICTATION_UNAVAILABLE' },
    PROVIDER_UNAVAILABLE: { status: 503, code: 'LIVE_DICTATION_UNAVAILABLE' },
    AUDIO_TOO_LONG: { status: 413, code: 'AUDIO_TOO_LONG' },
    TRANSCRIPTION_UNAVAILABLE: { status: 503, code: 'LIVE_DICTATION_UNAVAILABLE' },
    DICTATION_SESSION_NOT_FOUND: { status: 404, code: 'SESSION_NOT_FOUND' },
    LIVE_DICTATION_UNAVAILABLE: { status: 503, code: 'LIVE_DICTATION_UNAVAILABLE' },
  };

/** Builds a private no-store JSON response with a closed error code. */
function errorResponse(status: number, code: string): Response {
  return Response.json(
    { ok: false, code },
    { status, headers: { 'Cache-Control': NO_STORE_HEADER } },
  );
}

/** Returns the safe HTTP response for a gateway dictation failure. */
function gatewayErrorResponse(code: GatewayDictationErrorCode): Response {
  const mapped = GATEWAY_ERROR_RESPONSE[code];
  return errorResponse(mapped.status, mapped.code);
}

/**
 * Handles live dictation session actions without persisting audio or transcript data.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return errorResponse(401, 'UNAUTHORIZED');
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { status: true },
    });
    if (user?.status !== 'active') {
      return errorResponse(403, 'FORBIDDEN');
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return errorResponse(413, 'AUDIO_TOO_LONG');
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody) as unknown;
    } catch {
      return errorResponse(400, 'INVALID_REQUEST');
    }
    const parsed = dictationRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(400, 'INVALID_REQUEST');
    }

    const gateway = readGatewayConfig();
    if (!gateway.configured) {
      return errorResponse(503, 'LIVE_DICTATION_UNAVAILABLE');
    }

    const subject = session.user.id;
    if (parsed.data.action === 'start') {
      const result = await startDictationSession(gateway.config, subject);
      return result.ok
        ? Response.json(result, { headers: { 'Cache-Control': NO_STORE_HEADER } })
        : gatewayErrorResponse(result.code);
    }
    if (parsed.data.action === 'chunk') {
      const result = await chunkDictationSession(
        gateway.config,
        parsed.data.sessionId,
        subject,
        parsed.data.seq,
        parsed.data.audio,
      );
      return result.ok
        ? Response.json(result, { headers: { 'Cache-Control': NO_STORE_HEADER } })
        : gatewayErrorResponse(result.code);
    }
    if (parsed.data.action === 'finish') {
      const result = await finishDictationSession(gateway.config, parsed.data.sessionId, subject);
      return result.ok
        ? Response.json(result, { headers: { 'Cache-Control': NO_STORE_HEADER } })
        : gatewayErrorResponse(result.code);
    }

    const result = await cancelDictationSession(gateway.config, parsed.data.sessionId, subject);
    return result.ok
      ? Response.json(result, { headers: { 'Cache-Control': NO_STORE_HEADER } })
      : gatewayErrorResponse(result.code);
  } catch (error) {
    reportError(error, { area: 'agent.dictation' });
    return errorResponse(500, 'LIVE_DICTATION_UNAVAILABLE');
  }
}
