import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  GATEWAY_ENV_VARS,
  LOCAL_HTTP_HOSTS,
  MIN_GATEWAY_TOKEN_LENGTH,
  parseGatewayUrl,
  readGatewayConfig,
} from './config';
import { computePublicKeyFingerprint } from './crypto';

describe('gateway/config', () => {
  const { publicKey: validPublicKeyPem } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const validFingerprint = computePublicKeyFingerprint(validPublicKeyPem);
  const validToken = '0123456789abcdef0123456789abcdef';

  describe('constants', () => {
    it('exports expected token length, local HTTP hosts, and env variable names', () => {
      expect(MIN_GATEWAY_TOKEN_LENGTH).toBe(16);
      expect(Array.from(LOCAL_HTTP_HOSTS)).toEqual([
        'localhost',
        '127.0.0.1',
        'host.docker.internal',
      ]);
      expect(GATEWAY_ENV_VARS).toEqual([
        'AGENT_GATEWAY_URL',
        'AGENT_GATEWAY_TOKEN',
        'AGENT_KEYS_PUBLIC_KEY',
      ]);
    });
  });

  describe('parseGatewayUrl', () => {
    it('accepts HTTPS URLs for any host and strips trailing slashes', () => {
      expect(parseGatewayUrl('https://gateway.example.com')).toBe('https://gateway.example.com');
      expect(parseGatewayUrl('  https://gateway.example.com/  ')).toBe(
        'https://gateway.example.com',
      );
      expect(parseGatewayUrl('https://gateway.example.com///')).toBe('https://gateway.example.com');
      expect(parseGatewayUrl('https://gateway.example.com:8443/agent/')).toBe(
        'https://gateway.example.com:8443/agent',
      );
    });

    it('accepts plain HTTP only for allowed local hosts (case-insensitive)', () => {
      expect(parseGatewayUrl('http://localhost:4100')).toBe('http://localhost:4100');
      expect(parseGatewayUrl('http://LOCALHOST:4100/')).toBe('http://localhost:4100');
      expect(parseGatewayUrl('http://127.0.0.1:4100/')).toBe('http://127.0.0.1:4100');
      expect(parseGatewayUrl('http://host.docker.internal:4100///')).toBe(
        'http://host.docker.internal:4100',
      );
    });

    it('rejects remote HTTP URLs and unsupported protocols', () => {
      expect(parseGatewayUrl('http://gateway.example.com')).toBeNull();
      expect(parseGatewayUrl('http://0.0.0.0:4100')).toBeNull();
      expect(parseGatewayUrl('ftp://localhost:4100')).toBeNull();
      expect(parseGatewayUrl('file:///etc/passwd')).toBeNull();
      expect(parseGatewayUrl('ws://localhost:4100')).toBeNull();
    });

    it('rejects empty strings, malformed URLs, credentials, query strings, and hashes', () => {
      expect(parseGatewayUrl('')).toBeNull();
      expect(parseGatewayUrl('   ')).toBeNull();
      expect(parseGatewayUrl('not-a-valid-url')).toBeNull();
      expect(parseGatewayUrl('https://user@gateway.example.com')).toBeNull();
      expect(parseGatewayUrl('https://:secret@gateway.example.com')).toBeNull();
      expect(parseGatewayUrl('https://user:secret@gateway.example.com')).toBeNull();
      expect(parseGatewayUrl('https://gateway.example.com?token=123')).toBeNull();
      expect(parseGatewayUrl('https://gateway.example.com?')).toBeNull();
      expect(parseGatewayUrl('https://gateway.example.com#fragment')).toBeNull();
      expect(parseGatewayUrl('https://gateway.example.com#')).toBeNull();
    });
  });

  describe('readGatewayConfig', () => {
    it('returns missing when one or more required env vars are absent or blank', () => {
      expect(readGatewayConfig({})).toEqual({
        configured: false,
        reason: 'missing',
        missing: ['AGENT_GATEWAY_URL', 'AGENT_GATEWAY_TOKEN', 'AGENT_KEYS_PUBLIC_KEY'],
      });

      expect(
        readGatewayConfig({
          AGENT_GATEWAY_URL: 'https://gateway.example.com',
          AGENT_GATEWAY_TOKEN: '   ',
          AGENT_KEYS_PUBLIC_KEY: undefined,
        }),
      ).toEqual({
        configured: false,
        reason: 'missing',
        missing: ['AGENT_GATEWAY_TOKEN', 'AGENT_KEYS_PUBLIC_KEY'],
      });
    });

    it('returns invalid_url when AGENT_GATEWAY_URL fails URL validation', () => {
      expect(
        readGatewayConfig({
          AGENT_GATEWAY_URL: 'http://gateway.example.com',
          AGENT_GATEWAY_TOKEN: validToken,
          AGENT_KEYS_PUBLIC_KEY: validPublicKeyPem,
        }),
      ).toEqual({
        configured: false,
        reason: 'invalid_url',
        missing: [],
      });
    });

    it('returns invalid_token when trimmed AGENT_GATEWAY_TOKEN is shorter than 16 chars', () => {
      expect(
        readGatewayConfig({
          AGENT_GATEWAY_URL: 'https://gateway.example.com',
          AGENT_GATEWAY_TOKEN: '  short-token  ',
          AGENT_KEYS_PUBLIC_KEY: validPublicKeyPem,
        }),
      ).toEqual({
        configured: false,
        reason: 'invalid_token',
        missing: [],
      });
    });

    it('returns invalid_public_key when AGENT_KEYS_PUBLIC_KEY is not a valid RSA public key', () => {
      expect(
        readGatewayConfig({
          AGENT_GATEWAY_URL: 'https://gateway.example.com',
          AGENT_GATEWAY_TOKEN: validToken,
          AGENT_KEYS_PUBLIC_KEY: 'not-a-public-key',
        }),
      ).toEqual({
        configured: false,
        reason: 'invalid_public_key',
        missing: [],
      });
    });

    it('returns normalized config and fingerprint when all variables are valid', () => {
      const escapedPublicKey = `  ${validPublicKeyPem.trim().replace(/\n/g, '\\n')}  `;
      const result = readGatewayConfig({
        AGENT_GATEWAY_URL: '  http://localhost:4100/  ',
        AGENT_GATEWAY_TOKEN: `  ${validToken}  `,
        AGENT_KEYS_PUBLIC_KEY: escapedPublicKey,
      });

      expect(result).toEqual({
        configured: true,
        config: {
          baseUrl: 'http://localhost:4100',
          token: validToken,
          publicKeyPem: validPublicKeyPem.trim(),
          keyFingerprint: validFingerprint,
        },
      });
    });

    it('defaults to reading process.env when no env argument is passed', () => {
      const result = readGatewayConfig();
      expect(typeof result.configured).toBe('boolean');
    });
  });
});
