import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { getRequestLocale } from '@/lib/i18n/server';
import { prisma } from '@/lib/prisma';
import { reportError } from '@/lib/report-error';
import { pickTranscriptionKey } from '../chat/audio/pick-transcription-key';
import { transcribeAudioWithGateway } from '../gateway/client';
import { readGatewayConfig } from '../gateway/config';
import {
  agentProviderSchema,
  MAX_TRANSCRIPTION_SECONDS,
  TRANSCRIPTION_SAMPLE_RATE,
} from '../gateway/contract';
import { agentMessages } from '../messages';

// HTTP cache headers enforced on every transcription endpoint response.
const NO_STORE_HEADER = 'private, no-store';

// Maximum base64 length of a 120-second PCM16 mono recording (2 bytes per sample).
const MAX_AUDIO_BASE64_LENGTH =
  Math.ceil((MAX_TRANSCRIPTION_SECONDS * TRANSCRIPTION_SAMPLE_RATE * 2) / 3) * 4;

// Matches standard base64 with optional padding.
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

// Maximum character length of the requested model identifier.
const MAX_MODEL_LENGTH = 200;

// Zod schema validating POST /api/extensions/agent/transcribe request bodies.
const transcribeRequestBodySchema = z
  .object({
    audio: z.string().min(1),
    sampleRate: z.literal(TRANSCRIPTION_SAMPLE_RATE),
    provider: agentProviderSchema.optional(),
    model: z.string().trim().min(1).max(MAX_MODEL_LENGTH).optional(),
  })
  .strict();

// HTTP status used for each gateway or transport error code.
const GATEWAY_ERROR_STATUS: Record<string, number> = {
  INVALID_REQUEST: 400,
  AUDIO_TOO_LONG: 413,
  TRANSCRIPTION_UNAVAILABLE: 503,
};

/**
 * Builds a localized JSON error response with private no-store cache headers.
 */
function jsonError(status: number, code: string, error: string): Response {
  return Response.json({ code, error }, { status, headers: { 'Cache-Control': NO_STORE_HEADER } });
}

/**
 * Handles POST /api/extensions/agent/transcribe by verifying the session and
 * account status, validating the audio payload and forwarding it to the gateway
 * for local transcription, letting the gateway detect the spoken language.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const locale = await getRequestLocale();
    const copy = agentMessages[locale];

    const session = await getSession();
    if (!session?.user?.id) {
      return jsonError(401, 'UNAUTHORIZED', copy.errors.session);
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { status: true },
    });
    if (user?.status !== 'active') {
      return jsonError(403, 'FORBIDDEN', copy.errors.inactive);
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return jsonError(400, 'INVALID_REQUEST', copy.errors.invalid);
    }

    const parsedBody = transcribeRequestBodySchema.safeParse(rawBody);
    if (!parsedBody.success || !BASE64_PATTERN.test(parsedBody.data.audio)) {
      return jsonError(400, 'INVALID_REQUEST', copy.errors.invalid);
    }
    if (parsedBody.data.audio.length > MAX_AUDIO_BASE64_LENGTH) {
      return jsonError(413, 'AUDIO_TOO_LONG', copy.chat.voice.errors.tooLong);
    }

    const gatewayConfig = readGatewayConfig();
    if (!gatewayConfig.configured) {
      return jsonError(503, 'GATEWAY_NOT_CONFIGURED', copy.errors.gatewayNotConfigured);
    }

    // No language hint: people often speak a language other than the UI's, and the gateway detects it.
    // Keys are always read server-side so the client never supplies ciphertext.
    const savedKeys = await prisma.agentProviderKey.findMany({
      where: { userId: session.user.id },
      select: { provider: true, encryptedKey: true, defaultModel: true },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
    const parsedKeys = savedKeys.flatMap((row) => {
      const provider = agentProviderSchema.safeParse(row.provider);
      return provider.success ? [{ ...row, provider: provider.data }] : [];
    });
    const picked = pickTranscriptionKey(parsedKeys, {
      provider: parsedBody.data.provider,
      model: parsedBody.data.model,
    });

    const result = await transcribeAudioWithGateway(gatewayConfig.config, {
      audio: parsedBody.data.audio,
      sampleRate: TRANSCRIPTION_SAMPLE_RATE,
      ...(picked
        ? {
            provider: picked.key.provider,
            encryptedKey: picked.key.encryptedKey,
            ...(picked.model ? { model: picked.model } : {}),
          }
        : {}),
    });

    if (result.ok) {
      return Response.json(
        { text: result.text, engine: result.engine },
        { status: 200, headers: { 'Cache-Control': NO_STORE_HEADER } },
      );
    }

    const status = GATEWAY_ERROR_STATUS[result.code] ?? 502;
    const messages: Record<string, string> = {
      INVALID_REQUEST: copy.errors.invalid,
      AUDIO_TOO_LONG: copy.chat.voice.errors.tooLong,
      TRANSCRIPTION_UNAVAILABLE: copy.chat.voice.errors.transcriptionUnavailable,
      UNAUTHORIZED: copy.errors.unauthorized,
      GATEWAY_UNREACHABLE: copy.errors.gatewayUnreachable,
    };
    return jsonError(
      status,
      result.code,
      messages[result.code] ?? copy.chat.voice.errors.transcriptionFailed,
    );
  } catch (error) {
    reportError(error, { area: 'agent.transcribe' });
    return jsonError(
      500,
      'UNEXPECTED_ERROR',
      agentMessages.en.chat.voice.errors.transcriptionFailed,
    );
  }
}
