import {
  constants,
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  privateDecrypt,
} from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { MAX_API_KEY_LENGTH } from './contract';
import { computePublicKeyFingerprint, encryptProviderApiKey, normalizePem } from './crypto';

describe('gateway/crypto', () => {
  const { publicKey: publicKeyPem, privateKey: privateKeyPem } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const privateKeyObject = createPrivateKey(privateKeyPem);
  const derivedPublicKey = createPublicKey(privateKeyObject);
  const expectedFingerprint = createHash('sha256')
    .update(derivedPublicKey.export({ type: 'spki', format: 'der' }))
    .digest('hex');

  describe('normalizePem', () => {
    it('normalizes literal \\r\\n, literal \\n, raw CRLF, and surrounding whitespace', () => {
      const literalCrlf = '  line1\\r\\nline2\\r\\nline3  ';
      const literalLf = '\nline1\\nline2\\nline3\n';
      const rawCrlf = '  line1\r\nline2\r\nline3\r\n';

      expect(normalizePem(literalCrlf)).toBe('line1\nline2\nline3');
      expect(normalizePem(literalLf)).toBe('line1\nline2\nline3');
      expect(normalizePem(rawCrlf)).toBe('line1\nline2\nline3');
    });
  });

  describe('computePublicKeyFingerprint', () => {
    it('matches the canonical SPKI DER SHA-256 digest regardless of escaped newlines or CRLF', () => {
      const escapedLfPem = publicKeyPem.trim().replace(/\n/g, '\\n');
      const escapedCrlfPem = publicKeyPem.trim().replace(/\n/g, '\\r\\n');
      const rawCrlfPem = `  ${publicKeyPem.replace(/\n/g, '\r\n')}  `;

      expect(expectedFingerprint).toMatch(/^[a-f0-9]{64}$/);
      expect(computePublicKeyFingerprint(publicKeyPem)).toBe(expectedFingerprint);
      expect(computePublicKeyFingerprint(escapedLfPem)).toBe(expectedFingerprint);
      expect(computePublicKeyFingerprint(escapedCrlfPem)).toBe(expectedFingerprint);
      expect(computePublicKeyFingerprint(rawCrlfPem)).toBe(expectedFingerprint);
    });

    it('rejects malformed PEM strings without leaking the input', () => {
      const malformedInput = 'secret-garbage-pem-material-12345';
      let message = '';

      try {
        computePublicKeyFingerprint(malformedInput);
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }

      expect(message).toBe('Invalid public key PEM');
      expect(message).not.toContain(malformedInput);
    });

    it('rejects non-RSA public keys and private key PEMs without leaking key content', () => {
      const ed25519 = generateKeyPairSync('ed25519', {
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });

      expect(() => computePublicKeyFingerprint(ed25519.publicKey)).toThrow(
        'Public key must be an RSA public key',
      );

      let privateKeyError = '';
      try {
        computePublicKeyFingerprint(privateKeyPem);
      } catch (error) {
        privateKeyError = error instanceof Error ? error.message : '';
      }

      expect(privateKeyError).toBe('Public key must be an RSA public key');
      expect(privateKeyError).not.toContain('BEGIN PRIVATE KEY');
    });
  });

  describe('encryptProviderApiKey', () => {
    it('encrypts with RSA-OAEP SHA-256 so the matching private key decrypts the exact plaintext', () => {
      const plaintext = 'sk-ant-api03-super-secret-provider-key-9876';
      const escapedPublicPem = publicKeyPem.trim().replace(/\n/g, '\\n');

      const first = encryptProviderApiKey(publicKeyPem, plaintext);
      const second = encryptProviderApiKey(escapedPublicPem, plaintext);

      // RSA-OAEP uses randomized padding so repeated encryptions produce different ciphertexts.
      expect(first.encryptedKey).not.toBe(second.encryptedKey);
      expect(first.last4).toBe('9876');
      expect(first.keyFingerprint).toBe(expectedFingerprint);
      expect(second.last4).toBe('9876');
      expect(second.keyFingerprint).toBe(expectedFingerprint);

      const decryptedFirst = privateDecrypt(
        {
          key: privateKeyObject,
          padding: constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: 'sha256',
        },
        Buffer.from(first.encryptedKey, 'base64'),
      ).toString('utf8');

      const decryptedSecond = privateDecrypt(
        {
          key: privateKeyObject,
          padding: constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: 'sha256',
        },
        Buffer.from(second.encryptedKey, 'base64'),
      ).toString('utf8');

      expect(decryptedFirst).toBe(plaintext);
      expect(decryptedSecond).toBe(plaintext);
    });

    it('rejects invalid plaintext keys without leaking the secret', () => {
      const badSecrets = ['', 'sk-secret with whitespace', `sk-${'x'.repeat(MAX_API_KEY_LENGTH)}`];

      for (const secret of badSecrets) {
        let message = '';
        try {
          encryptProviderApiKey(publicKeyPem, secret);
        } catch (error) {
          message = error instanceof Error ? error.message : '';
        }

        expect(message).toBe('Invalid provider API key');
        if (secret.length > 0) {
          expect(message).not.toContain(secret);
        }
      }
    });

    it('rejects plaintext exceeding RSA-2048 OAEP-SHA256 capacity without leaking the secret', () => {
      const oversizedPlaintext = `sk-${'z'.repeat(250)}`;
      let message = '';

      try {
        encryptProviderApiKey(publicKeyPem, oversizedPlaintext);
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }

      expect(message).toBe('Failed to encrypt provider API key');
      expect(message).not.toContain(oversizedPlaintext);
    });

    it('rejects invalid public key PEMs during encryption without leaking PEM or plaintext', () => {
      const badPem = 'malformed-pem-content-xyz';
      const secret = 'sk-live-do-not-leak-0001';
      let message = '';

      try {
        encryptProviderApiKey(badPem, secret);
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }

      expect(message).toBe('Invalid public key PEM');
      expect(message).not.toContain(badPem);
      expect(message).not.toContain(secret);
    });
  });
});
