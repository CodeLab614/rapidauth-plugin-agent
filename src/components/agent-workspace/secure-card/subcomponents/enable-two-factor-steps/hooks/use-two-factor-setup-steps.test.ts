import { describe, expect, it, vi } from 'vitest';
import { mountComponent } from '../../../../../../testing/react-hook-runtime';
import { useTwoFactorSetupSteps } from './use-two-factor-setup-steps';
import type { TwoFactorSetupStepsHandle } from './use-two-factor-setup-steps';

vi.mock(
  'react',
  async () => (await import('../../../../../../testing/react-hook-runtime')).reactMock,
);

describe('useTwoFactorSetupSteps', () => {
  it('walks password, scan and backup steps and can go back to the password', () => {
    const hook = mountComponent<undefined, TwoFactorSetupStepsHandle>(
      useTwoFactorSetupSteps,
      undefined,
    );
    expect(hook.current).toMatchObject({ step: 'password', totpURI: '', backupCodes: [] });

    hook.current.receiveSetupData({ totpURI: 'otpauth://totp/x', backupCodes: ['a', 'b'] });
    expect(hook.current).toMatchObject({
      step: 'scan',
      totpURI: 'otpauth://totp/x',
      backupCodes: ['a', 'b'],
    });

    hook.current.showBackupCodes();
    expect(hook.current.step).toBe('backup');

    hook.current.backToPassword();
    expect(hook.current.step).toBe('password');
  });
});
