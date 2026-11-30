import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BackupCodesStep,
  PasswordStepForm,
  QRCodeStep,
  VerifyCodeForm,
} from '@/components/dashboard';
import { agentMessages } from '../../../../../messages';
import { findAll, mountComponent } from '../../../../../testing/react-hook-runtime';
import { EnableTwoFactorSteps } from './enable-two-factor-steps';

vi.mock('react', async () => (await import('../../../../../testing/react-hook-runtime')).reactMock);
vi.mock('@/components/dashboard', () => ({
  PasswordStepForm: () => null,
  QRCodeStep: () => null,
  VerifyCodeForm: () => null,
  BackupCodesStep: () => null,
}));

/** Reads the props of the first element of a type in the mounted tree. */
function propsOf<P>(root: unknown, type: unknown): P {
  return findAll(root as never, type)[0].props as P;
}

describe('EnableTwoFactorSteps', () => {
  const onDone = vi.fn();
  const onCancel = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('walks the core pieces in order and finishes with the backup codes', () => {
    const hook = mountComponent(EnableTwoFactorSteps, { locale: 'en' as const, onDone, onCancel });
    const { steps } = agentMessages.en.secureCard;
    expect(JSON.stringify(hook.current)).toContain(steps.password.title);
    expect(findAll(hook.current, QRCodeStep)).toHaveLength(0);

    const password = propsOf<{
      onSuccess: (data: { totpURI: string; backupCodes: string[] }) => void;
      onCancel: () => void;
    }>(hook.current, PasswordStepForm);
    expect(password.onCancel).toBe(onCancel);
    password.onSuccess({ totpURI: 'otpauth://totp/x', backupCodes: ['code-1'] });

    expect(JSON.stringify(hook.current)).toContain(steps.scan.title);
    expect(propsOf<{ totpURI: string }>(hook.current, QRCodeStep).totpURI).toBe('otpauth://totp/x');
    const verify = propsOf<{ onSuccess: () => void; onBack: () => void }>(
      hook.current,
      VerifyCodeForm,
    );
    verify.onBack();
    expect(findAll(hook.current, PasswordStepForm)).toHaveLength(1);

    propsOf<{ onSuccess: (data: { totpURI: string; backupCodes: string[] }) => void }>(
      hook.current,
      PasswordStepForm,
    ).onSuccess({ totpURI: 'otpauth://totp/y', backupCodes: ['code-2'] });
    propsOf<{ onSuccess: () => void }>(hook.current, VerifyCodeForm).onSuccess();

    expect(JSON.stringify(hook.current)).toContain(steps.backup.title);
    const backup = propsOf<{ backupCodes: string[]; onComplete: () => void }>(
      hook.current,
      BackupCodesStep,
    );
    expect(backup.backupCodes).toEqual(['code-2']);
    backup.onComplete();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
