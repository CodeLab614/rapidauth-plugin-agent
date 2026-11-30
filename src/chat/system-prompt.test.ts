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
    expect(prompt).toContain(
      "Always reply in Spanish, the language saved in the user's RapidAuth profile",
    );
    expect(prompt).toContain('whatever language the user writes in');
    expect(prompt).toContain('read and write tools');
    expect(prompt).toContain('ask concise follow-up questions');
    expect(prompt).toContain('Never fabricate metrics, counts, or records.');
    expect(prompt).toContain('confirmation_required');
    expect(prompt).toContain('never claim it has already run');
    expect(prompt).toContain('You cannot open screens or navigate the dashboard.');
    expect(prompt).toContain('never claim to navigate or open it');
    expect(prompt).toContain('Prefer Markdown tables for lists of records');
    expect(prompt).toContain('bullet lists for summaries');
    expect(prompt).toContain('If no tool covers the section, say so.');
  });

  it('tells the model to use the ui_ tools for secure flows and never ask for secrets in the chat', () => {
    const prompt = buildAgentSystemPrompt({ locale: 'en', role: 'user' });

    expect(prompt).toContain('call the matching ui_ tool');
    expect(prompt).toContain('only has the cards that apply to the account right now');
    expect(prompt).toContain('only when the latest user message asks for that change');
    expect(prompt).toContain('Never reopen a card because an earlier message mentioned it');
    expect(prompt).toContain('never ask the user to type passwords, codes or files in the chat');
  });

  it('defaults to English for en locale and omits name when blank or missing', () => {
    const withoutName = buildAgentSystemPrompt({ locale: 'en', role: 'user' });
    const blankName = buildAgentSystemPrompt({
      locale: 'en',
      role: 'user',
      userName: '   ',
    });

    expect(withoutName).toContain('Current user role: user.');
    expect(withoutName).toContain('Always reply in English');
    expect(withoutName).not.toContain('Current user:');
    expect(blankName).toBe(withoutName);
  });

  it('tells the model that an admin without 2FA must turn it on instead of calling them a user', () => {
    const prompt = buildAgentSystemPrompt({
      locale: 'es',
      role: 'user',
      userName: 'Admin Preview',
      adminNeedsTwoFactor: true,
    });
    const unnamed = buildAgentSystemPrompt({
      locale: 'en',
      role: 'user',
      adminNeedsTwoFactor: true,
    });

    expect(prompt).toContain('Current user: Admin Preview. Their account role is admin');
    expect(prompt).toContain('turn on two-factor authentication in Profile > Security');
    expect(prompt).toContain('never say their role is user');
    expect(prompt).not.toContain('(role: user)');
    expect(unnamed).toContain('Current user: an administrator.');
  });

  it('states the live two-step verification state so earlier messages cannot mislead the model', () => {
    const off = buildAgentSystemPrompt({ locale: 'en', role: 'user' });
    const on = buildAgentSystemPrompt({ locale: 'es', role: 'admin', twoFactorEnabled: true });

    expect(off).toContain('two-step verification is OFF');
    expect(off).not.toContain('grants the admin actions');
    expect(on).toContain('two-step verification is ON');
    expect(on).toContain('overrides anything said earlier in the conversation');
    expect(on).toContain('having it on is what grants the admin actions');
  });
});
