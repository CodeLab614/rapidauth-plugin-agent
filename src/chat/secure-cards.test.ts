import { describe, expect, it } from 'vitest';
import {
  getSecureCardActionName,
  getSecureCardKind,
  getSecureCardToolDefinitions,
  isSecureCardTool,
  SECURE_CARD_KINDS,
  SECURE_CARD_TOOL_DEFINITIONS,
  SECURE_CARD_TOOL_RESULT,
} from './secure-cards';

describe('chat/secure-cards', () => {
  it('defines one provider-safe tool per card with an empty strict input schema', () => {
    expect(SECURE_CARD_TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual([
      'ui_enable_two_factor',
      'ui_disable_two_factor',
      'ui_change_password',
      'ui_upload_avatar',
      'ui_delete_account',
    ]);
    for (const tool of SECURE_CARD_TOOL_DEFINITIONS) {
      expect(tool.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
      expect(tool.inputSchema).toEqual({
        type: 'object',
        properties: {},
        additionalProperties: false,
      });
      expect(tool.description).toContain('you will never see what they type');
    }
  });

  it('maps every tool to its card and rejects other names', () => {
    expect(SECURE_CARD_TOOL_DEFINITIONS.map((tool) => getSecureCardKind(tool.name))).toEqual([
      ...SECURE_CARD_KINDS,
    ]);
    expect(getSecureCardKind('users_list')).toBeNull();
    expect(getSecureCardKind('toString')).toBeNull();
    expect(isSecureCardTool('ui_change_password')).toBe(true);
    expect(isSecureCardTool('users_list')).toBe(false);
  });

  it('builds the trace action name and a fixed tool result without values', () => {
    expect(getSecureCardActionName('uploadAvatar')).toBe('ui.uploadAvatar');
    expect(SECURE_CARD_TOOL_RESULT.status).toBe('card_opened');
    expect(SECURE_CARD_TOOL_RESULT.note).toContain('you never see the values');
  });

  it('offers only the cards that apply to the account security state', () => {
    const names = (twoFactorEnabled: boolean, hasPassword: boolean) =>
      getSecureCardToolDefinitions({ twoFactorEnabled, hasPassword }).map((tool) => tool.name);

    expect(names(false, true)).toEqual([
      'ui_enable_two_factor',
      'ui_change_password',
      'ui_upload_avatar',
      'ui_delete_account',
    ]);
    expect(names(true, true)).toEqual([
      'ui_disable_two_factor',
      'ui_change_password',
      'ui_upload_avatar',
      'ui_delete_account',
    ]);
    expect(names(false, false)).toEqual([
      'ui_enable_two_factor',
      'ui_upload_avatar',
      'ui_delete_account',
    ]);
  });
});
