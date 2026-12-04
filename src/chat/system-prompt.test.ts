import { describe, expect, it } from 'vitest';
import { buildAgentSystemPrompt } from './system-prompt';

describe('chat/system-prompt', () => {
  it('builds a concise English prompt covering read/write tools, parameter clarification, and confirmation cards', () => {
    const { system, systemContext } = buildAgentSystemPrompt({
      locale: 'es',
      role: 'admin',
      userName: '  Ana Garcia  ',
    });

    expect(systemContext).toContain('Current user: Ana Garcia (role: admin).');
    expect(systemContext).toContain(
      "Always reply in Spanish, the language saved in the user's RapidAuth profile",
    );
    expect(systemContext).toContain('whatever language the user writes in');
    expect(system).toContain('read and write tools');
    expect(system).toContain('ask concise follow-up questions');
    expect(system).toContain('Never fabricate metrics, counts, or records.');
    expect(system).toContain('confirmation_required');
    expect(system).toContain('never claim it has already run');
    expect(system).toContain('You cannot open screens or navigate the dashboard.');
    expect(system).toContain('never claim to navigate or open it');
    expect(system).toContain('Prefer Markdown tables for lists of records');
    expect(system).toContain('bullet lists for summaries');
    expect(system).toContain('If no tool covers the section, say so.');
  });

  it('tells the model to use the ui_ tools for secure flows and never ask for secrets in the chat', () => {
    const { system } = buildAgentSystemPrompt({ locale: 'en', role: 'user' });

    expect(system).toContain('call the matching ui_ tool');
    expect(system).toContain('only has the cards that apply to the account right now');
    expect(system).toContain('only when the latest user message asks for that change');
    expect(system).toContain('Never reopen a card because an earlier message mentioned it');
    expect(system).toContain('never ask the user to type passwords, codes or files in the chat');
  });

  it('defaults to English for en locale and omits name when blank or missing', () => {
    const withoutName = buildAgentSystemPrompt({ locale: 'en', role: 'user' });
    const blankName = buildAgentSystemPrompt({
      locale: 'en',
      role: 'user',
      userName: '   ',
    });

    expect(withoutName.systemContext).toContain('Current user role: user.');
    expect(withoutName.systemContext).toContain('Always reply in English');
    expect(withoutName.systemContext).not.toContain('Current user:');
    expect(blankName).toEqual(withoutName);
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

    expect(prompt.systemContext).toContain(
      'Current user: Admin Preview. Their account role is admin',
    );
    expect(prompt.systemContext).toContain(
      'turn on two-factor authentication in Profile > Security',
    );
    expect(prompt.systemContext).toContain('never say their role is user');
    expect(prompt.systemContext).not.toContain('(role: user)');
    expect(unnamed.systemContext).toContain('Current user: an administrator.');
  });

  it('states the live two-step verification state so earlier messages cannot mislead the model', () => {
    const off = buildAgentSystemPrompt({ locale: 'en', role: 'user' });
    const on = buildAgentSystemPrompt({ locale: 'es', role: 'admin', twoFactorEnabled: true });

    expect(off.systemContext).toContain('two-step verification is OFF');
    expect(off.systemContext).not.toContain('grants the admin actions');
    expect(on.systemContext).toContain('two-step verification is ON');
    expect(on.systemContext).toContain('overrides anything said earlier in the conversation');
    expect(on.systemContext).toContain('having it on is what grants the admin actions');
  });

  it('keeps fixed instructions identical across every personal context and free of personal data', () => {
    const prompts = [
      buildAgentSystemPrompt({ locale: 'en', role: 'user', userName: 'Ada' }),
      buildAgentSystemPrompt({
        locale: 'es',
        role: 'admin',
        userName: 'Grace',
        twoFactorEnabled: true,
      }),
      buildAgentSystemPrompt({
        locale: 'es',
        role: 'user',
        userName: 'Admin Example',
        adminNeedsTwoFactor: true,
      }),
    ];

    expect(new Set(prompts.map(({ system }) => system)).size).toBe(1);
    for (const { system, systemContext } of prompts) {
      expect(system).not.toContain('Ada');
      expect(system).not.toContain('Grace');
      expect(system).not.toContain('Admin Example');
      expect(system).not.toContain('role:');
      expect(system).not.toContain('two-step verification is');
      expect(system).not.toContain('Always reply in');
      expect(systemContext).toContain('Current user');
    }
  });
});
