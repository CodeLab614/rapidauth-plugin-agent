import { describe, expect, it } from 'vitest';
import { getOfferedSecureCards } from './get-offered-secure-cards';

describe('chat/get-offered-secure-cards', () => {
  it('offers the disable card once 2FA is on and refuses a stale enable call', () => {
    const offered = getOfferedSecureCards({ twoFactorEnabled: true, hasPassword: true });

    expect(offered.definitions.map((tool) => tool.name)).toContain('ui_disable_two_factor');
    expect(offered.getCard('ui_disable_two_factor')).toBe('disableTwoFactor');
    expect(offered.getCard('ui_enable_two_factor')).toBeNull();
    expect(offered.getCard('users_list')).toBeNull();
  });

  it('offers the enable card while 2FA is off and no password card without a password', () => {
    const offered = getOfferedSecureCards({ twoFactorEnabled: false, hasPassword: false });

    expect(offered.getCard('ui_enable_two_factor')).toBe('enableTwoFactor');
    expect(offered.getCard('ui_disable_two_factor')).toBeNull();
    expect(offered.getCard('ui_change_password')).toBeNull();
  });
});
