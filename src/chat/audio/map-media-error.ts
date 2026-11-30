import type { DictationErrorCode } from './types';

/**
 * Maps a getUserMedia failure (a DOMException name) or an insecure page into
 * a dictation error code the interface can localize.
 */
export function mapMediaError(error: unknown, isSecureContext = true): DictationErrorCode {
  if (!isSecureContext) {
    return 'insecureContext';
  }

  const name =
    typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : '';

  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'permissionDenied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'noMicrophone';
    default:
      return 'unknown';
  }
}
