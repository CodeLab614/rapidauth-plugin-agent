import { describe, expect, it } from 'vitest';
import { buildAgentSystemPrompt } from './system-prompt';

describe('chat/system-prompt', () => {
  it('builds a concise English prompt covering read/write tools, parameter clarification, and confirmation cards', () => {
    const prompt = buildAgentSystemPrompt({
      locale: 'es',
      role: 'admin',
      userName: '  Ana Garcia  ',
    });

    expect(prompt).toContain('Current user: Ana Garcia (role: admin).');
    expect(prompt).toContain('defaulting to Spanish');
    expect(prompt).toContain('read and write tools');
    expect(prompt).toContain('ask concise follow-up questions');
    expect(prompt).toContain('Never fabricate metrics, counts, or records.');
    expect(prompt).toContain('confirmation_required');
    expect(prompt).toContain('never claim it has already run');
  });

  it('defaults to English for en locale and omits name when blank or missing', () => {
    const withoutName = buildAgentSystemPrompt({ locale: 'en', role: 'user' });
    const blankName = buildAgentSystemPrompt({
      locale: 'en',
      role: 'user',
      userName: '   ',
    });

    expect(withoutName).toContain('Current user role: user.');
    expect(withoutName).toContain('defaulting to English');
    expect(withoutName).not.toContain('Current user:');
    expect(blankName).toBe(withoutName);
  });
});
