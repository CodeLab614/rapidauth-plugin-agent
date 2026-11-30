import { describe, expect, it } from 'vitest';
import { resolveReplyLocale } from './resolve-reply-locale';

describe('chat/resolve-reply-locale', () => {
  it('uses the language saved on the profile over the request locale', () => {
    expect(resolveReplyLocale('es', 'en')).toBe('es');
    expect(resolveReplyLocale('en', 'es')).toBe('en');
  });

  it('falls back to the request locale when the saved value is unknown or missing', () => {
    expect(resolveReplyLocale('fr', 'es')).toBe('es');
    expect(resolveReplyLocale(null, 'en')).toBe('en');
  });
});
