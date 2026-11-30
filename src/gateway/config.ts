import { computePublicKeyFingerprint, normalizePem } from './crypto';

// Minimum trimmed character length required for AGENT_GATEWAY_TOKEN.
export const MIN_GATEWAY_TOKEN_LENGTH = 16;

// Local hostnames allowed to use plain HTTP when connecting to the gateway.
export const LOCAL_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', 'host.docker.internal']);

// Environment variable names required to connect RapidAuth to the agent gateway.
export const GATEWAY_ENV_VARS = [
  'AGENT_GATEWAY_URL',
  'AGENT_GATEWAY_TOKEN',
  'AGENT_KEYS_PUBLIC_KEY',
] as const;

// Name of a required agent gateway environment variable.
export type GatewayEnvVar = (typeof GATEWAY_ENV_VARS)[number];

// Validated runtime configuration for communicating with the agent gateway.
export interface GatewayConfig {
  baseUrl: string;
  token: string;
  publicKeyPem: string;
  keyFingerprint: string;
}

// Machine-readable reason why the gateway configuration is unavailable.
export type GatewayConfigErrorReason =
  'missing' | 'invalid_url' | 'invalid_token' | 'invalid_public_key';

// Discriminated union returned when reading and validating gateway environment variables.
export type GatewayConfigResult =
  | { configured: true; config: GatewayConfig }
  | {
      configured: false;
      reason: GatewayConfigErrorReason;
      missing: GatewayEnvVar[];
    };

/**
 * Validates and normalizes an agent gateway base URL, enforcing HTTPS for remote
 * hosts and rejecting embedded credentials, query strings, and URL fragments.
 */
export function parseGatewayUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (
    url.username !== '' ||
    url.password !== '' ||
    trimmed.includes('?') ||
    trimmed.includes('#')
  ) {
    return null;
  }

  if (url.protocol === 'https:') {
    const normalizedPath = url.pathname.replace(/\/+$/, '');
    return `${url.origin}${normalizedPath}`;
  }

  if (url.protocol === 'http:' && LOCAL_HTTP_HOSTS.has(url.hostname.toLowerCase())) {
    const normalizedPath = url.pathname.replace(/\/+$/, '');
    return `${url.origin}${normalizedPath}`;
  }

  return null;
}

/**
 * Reads and validates the gateway URL, bearer token, and RSA public key from
 * the provided environment map without exposing secret values on failure.
 */
export function readGatewayConfig(
  env: Record<string, string | undefined> = process.env,
): GatewayConfigResult {
  const rawUrl = env.AGENT_GATEWAY_URL ?? '';
  const rawToken = env.AGENT_GATEWAY_TOKEN ?? '';
  const rawPublicKey = env.AGENT_KEYS_PUBLIC_KEY ?? '';
  const missing: GatewayEnvVar[] = [];

  if (rawUrl.trim().length === 0) {
    missing.push('AGENT_GATEWAY_URL');
  }
  if (rawToken.trim().length === 0) {
    missing.push('AGENT_GATEWAY_TOKEN');
  }
  if (rawPublicKey.trim().length === 0) {
    missing.push('AGENT_KEYS_PUBLIC_KEY');
  }

  if (missing.length > 0) {
    return { configured: false, reason: 'missing', missing };
  }

  const baseUrl = parseGatewayUrl(rawUrl);
  if (baseUrl === null) {
    return { configured: false, reason: 'invalid_url', missing: [] };
  }

  const token = rawToken.trim();
  if (token.length < MIN_GATEWAY_TOKEN_LENGTH) {
    return { configured: false, reason: 'invalid_token', missing: [] };
  }

  let keyFingerprint: string;
  try {
    keyFingerprint = computePublicKeyFingerprint(rawPublicKey);
  } catch {
    return { configured: false, reason: 'invalid_public_key', missing: [] };
  }

  return {
    configured: true,
    config: {
      baseUrl,
      token,
      publicKeyPem: normalizePem(rawPublicKey),
      keyFingerprint,
    },
  };
}
