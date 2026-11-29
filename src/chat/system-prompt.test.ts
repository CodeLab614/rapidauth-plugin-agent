import { describe, expect, it } from 'vitest';
import { buildAgentSystemPrompt } from './system-prompt';

describe('chat/system-prompt', () => {
  it('builds a concise English prompt defaulting to Spanish for es locale with user name and role', () => {
    const prompt = buildAgentSystemPrompt({
      locale: 'es',
      role: 'admin',
      userName: '  Ana Garcia  ',
    });

    expect(prompt).toContain('Current user: Ana Garcia (role: admin).');
    expect(prompt).toContain('defaulting to Spanish');
    expect(prompt).toContain('read-only tools');
    expect(prompt).toContain('Never fabricate metrics, counts, or records.');
    expect(prompt).toContain('classic dashboard');
  });

  it('defaults to English for en locale and omits name when blank or missing', () => {
    const withoutName = buildAgentSystemPrompt({ locale: 'en', role: 'user' });
    const blankName = buildAgentSystemPrompt({ locale: 'en', role: 'user', userName: '   ' });

    expect(withoutName).toContain('Current user role: user.');
    expect(withoutName).toContain('defaulting to English');
    expect(withoutName).not.toContain('Current user:');
    expect(blankName).toBe(withoutName);
  });
});
