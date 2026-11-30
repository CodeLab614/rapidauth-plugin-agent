import { describe, expect, it } from 'vitest';
import { mapMediaError } from './map-media-error';

describe('mapMediaError', () => {
  it.each([
    ['NotAllowedError', 'permissionDenied'],
    ['SecurityError', 'permissionDenied'],
    ['NotFoundError', 'noMicrophone'],
    ['OverconstrainedError', 'noMicrophone'],
    ['AbortError', 'unknown'],
  ])('maps %s to %s', (name, code) => {
    expect(mapMediaError(new DOMException('x', name))).toBe(code);
  });

  it('reports an insecure context before inspecting the error', () => {
    expect(mapMediaError(new DOMException('x', 'NotAllowedError'), false)).toBe('insecureContext');
  });

  it('falls back to unknown for non-object errors', () => {
    expect(mapMediaError('boom')).toBe('unknown');
    expect(mapMediaError(null)).toBe('unknown');
  });
});
