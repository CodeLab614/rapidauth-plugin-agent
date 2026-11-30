import type { GatewayConfig } from './config';
import {
  gatewayErrorSchema,
  gatewayHealthSchema,
  gatewayKeyTestSuccessSchema,
  gatewayTranscriptionSuccessSchema,
} from './contract';
import type {
  AgentProvider,
  GatewayErrorCode,
  ProviderModel,
  TranscriptionEngine,
} from './contract';

// Default timeout in milliseconds for HTTP calls to the agent gateway.
export const DEFAULT_GATEWAY_TIMEOUT_MS = 12_000;

// Optional overrides for gateway HTTP requests (timeout and fetch implementation).
export interface GatewayFetchOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

// Outcome of querying GET /v1/health and verifying the gateway public key fingerprint.
export type GatewayHealthStatus =
  | { status: 'ok'; version: string; keyFingerprint: string }
  | {
      status: 'key_mismatch';
      version: string;
      gatewayFingerprint: string;
      localFingerprint: string;
    }
  | { status: 'unreachable' };

// Closed error codes returned when verifying an encrypted provider key with the gateway.
export type GatewayKeyTestErrorCode = GatewayErrorCode | 'GATEWAY_UNREACHABLE';

// Request body sent to POST /v1/keys/test on the agent gateway.
export interface GatewayKeyTestPayload {
  provider: AgentProvider;
  encryptedKey: string;
}

// Outcome of calling POST /v1/keys/test on the agent gateway.
export type GatewayKeyTestResult =
  { ok: true; models: ProviderModel[] } | { ok: false; code: GatewayKeyTestErrorCode };

/**
 * Safely parses a JSON response body, returning null if the payload is malformed.
 */
async function readJsonSafely(
  response: Response,
): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data: unknown = await response.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

/**
 * Checks gateway availability via GET /v1/health and verifies that the gateway's
 * reported key fingerprint matches the local public key fingerprint.
 */
export async function checkGatewayHealth(
  config: GatewayConfig,
  options?: GatewayFetchOptions,
): Promise<GatewayHealthStatus> {
  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_GATEWAY_TIMEOUT_MS;

  let response: Response;
  try {
    response = await fetchFn(`${config.baseUrl}/v1/health`, {
      method: 'GET',
      headers: {
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { status: 'unreachable' };
  }

  if (response.status !== 200) {
    return { status: 'unreachable' };
  }

  const body = await readJsonSafely(response);
  if (!body.ok) {
    return { status: 'unreachable' };
  }

  const parsed = gatewayHealthSchema.safeParse(body.data);
  if (!parsed.success) {
    return { status: 'unreachable' };
  }

  if (parsed.data.keyFingerprint !== config.keyFingerprint) {
    return {
      status: 'key_mismatch',
      version: parsed.data.version,
      gatewayFingerprint: parsed.data.keyFingerprint,
      localFingerprint: config.keyFingerprint,
    };
  }

  return {
    status: 'ok',
    version: parsed.data.version,
    keyFingerprint: parsed.data.keyFingerprint,
  };
}

/**
 * Sends an encrypted provider API key to POST /v1/keys/test using Bearer auth
 * and maps the gateway response without ever leaking tokens or ciphertexts.
 */
export async function testEncryptedKeyWithGateway(
  config: GatewayConfig,
  payload: GatewayKeyTestPayload,
  options?: GatewayFetchOptions,
): Promise<GatewayKeyTestResult> {
  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_GATEWAY_TIMEOUT_MS;

  let response: Response;
  try {
    response = await fetchFn(`${config.baseUrl}/v1/keys/test`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        provider: payload.provider,
        encryptedKey: payload.encryptedKey,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, code: 'GATEWAY_UNREACHABLE' };
  }

  const body = await readJsonSafely(response);
  if (!body.ok) {
    return { ok: false, code: 'GATEWAY_UNREACHABLE' };
  }

  if (response.status === 200) {
    const success = gatewayKeyTestSuccessSchema.safeParse(body.data);
    if (success.success) {
      return { ok: true, models: success.data.models };
    }
  }

  const errorPayload = gatewayErrorSchema.safeParse(body.data);
  if (errorPayload.success) {
    return { ok: false, code: errorPayload.data.code };
  }

  return { ok: false, code: 'GATEWAY_UNREACHABLE' };
}

// Timeout in milliseconds for transcribing one audio recording (local Whisper can be slow).
export const TRANSCRIPTION_TIMEOUT_MS = 90_000;

// Request body sent to POST /v1/audio/transcriptions on the agent gateway.
export interface GatewayTranscriptionPayload {
  audio: string;
  sampleRate: number;
  language?: 'en' | 'es';
  provider?: AgentProvider;
  encryptedKey?: string;
  model?: string;
}

// Outcome of calling POST /v1/audio/transcriptions on the agent gateway.
export type GatewayTranscriptionResult =
  | { ok: true; text: string; engine: TranscriptionEngine }
  | { ok: false; code: GatewayKeyTestErrorCode };

/**
 * Sends base64 PCM16 mono audio to POST /v1/audio/transcriptions using Bearer
 * auth and maps the gateway response to the transcribed text or an error code.
 */
export async function transcribeAudioWithGateway(
  config: GatewayConfig,
  payload: GatewayTranscriptionPayload,
  options?: GatewayFetchOptions,
): Promise<GatewayTranscriptionResult> {
  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? TRANSCRIPTION_TIMEOUT_MS;

  let response: Response;
  try {
    response = await fetchFn(`${config.baseUrl}/v1/audio/transcriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        audio: payload.audio,
        sampleRate: payload.sampleRate,
        ...(payload.language ? { language: payload.language } : {}),
        ...(payload.provider && payload.encryptedKey
          ? {
              provider: payload.provider,
              encryptedKey: payload.encryptedKey,
              ...(payload.model ? { model: payload.model } : {}),
            }
          : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, code: 'GATEWAY_UNREACHABLE' };
  }

  const body = await readJsonSafely(response);
  if (!body.ok) {
    return { ok: false, code: 'GATEWAY_UNREACHABLE' };
  }

  if (response.status === 200) {
    const success = gatewayTranscriptionSuccessSchema.safeParse(body.data);
    if (success.success) {
      return { ok: true, text: success.data.text, engine: success.data.engine };
    }
  }

  const errorPayload = gatewayErrorSchema.safeParse(body.data);
  if (errorPayload.success) {
    return { ok: false, code: errorPayload.data.code };
  }

  return { ok: false, code: 'GATEWAY_UNREACHABLE' };
}
