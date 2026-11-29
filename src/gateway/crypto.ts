import { constants, createHash, createPublicKey, publicEncrypt } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

import { extractApiKeyLast4, plaintextApiKeySchema } from './contract';

// Encrypted provider API key payload ready to persist or send to the gateway.
export interface EncryptedApiKey {
  encryptedKey: string;
  last4: string;
  keyFingerprint: string;
}

/**
 * Normalizes a PEM string from environment variables by converting literal and
 * raw CRLF/LF sequences to Unix newlines and trimming surrounding whitespace.
 */
export function normalizePem(value: string): string {
  return value
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
}

/**
 * Parses and validates an RSA public key PEM without echoing PEM content in errors.
 */
function loadRsaPublicKey(publicKeyPem: string): KeyObject {
  const normalized = normalizePem(publicKeyPem);

  if (normalized.includes('PRIVATE KEY')) {
    throw new Error('Public key must be an RSA public key');
  }

  let key: KeyObject;
  try {
    key = createPublicKey(normalized);
  } catch {
    throw new Error('Invalid public key PEM');
  }

  if (key.type !== 'public' || key.asymmetricKeyType !== 'rsa') {
    throw new Error('Public key must be an RSA public key');
  }

  return key;
}

/**
 * Exports a validated RSA public key as canonical SPKI DER and hashes it with SHA-256.
 */
function fingerprintRsaPublicKey(key: KeyObject): string {
  const spkiDer = key.export({ type: 'spki', format: 'der' });

  return createHash('sha256').update(spkiDer).digest('hex');
}

/**
 * Computes the canonical lowercase 64-character SHA-256 hex fingerprint of an
 * RSA public key PEM in SPKI DER format, matching the gateway byte-for-byte.
 */
export function computePublicKeyFingerprint(publicKeyPem: string): string {
  const key = loadRsaPublicKey(publicKeyPem);

  return fingerprintRsaPublicKey(key);
}

/**
 * Validates and encrypts a plaintext provider API key with RSA-OAEP SHA-256,
 * returning base64 ciphertext, last four characters, and the public key fingerprint.
 */
export function encryptProviderApiKey(publicKeyPem: string, plaintextKey: string): EncryptedApiKey {
  const parsed = plaintextApiKeySchema.safeParse(plaintextKey);
  if (!parsed.success) {
    throw new Error('Invalid provider API key');
  }

  const key = loadRsaPublicKey(publicKeyPem);
  const keyFingerprint = fingerprintRsaPublicKey(key);

  try {
    const encrypted = publicEncrypt(
      {
        key,
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      Buffer.from(parsed.data, 'utf8'),
    );

    return {
      encryptedKey: encrypted.toString('base64'),
      last4: extractApiKeyLast4(parsed.data),
      keyFingerprint,
    };
  } catch {
    throw new Error('Failed to encrypt provider API key');
  }
}
