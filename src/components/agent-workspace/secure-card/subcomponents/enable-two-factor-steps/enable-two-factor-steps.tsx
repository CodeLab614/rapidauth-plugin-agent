'use client';

import type * as React from 'react';
import {
  BackupCodesStep,
  PasswordStepForm,
  QRCodeStep,
  VerifyCodeForm,
} from '@/components/dashboard';
import type { Locale } from '@/lib/i18n/locale';
import { agentMessages } from '../../../../../messages';
import { useTwoFactorSetupSteps } from './hooks/use-two-factor-setup-steps';

// Props accepted by the inline two-step verification setup.
export interface EnableTwoFactorStepsProps {
  locale: Locale;
  onDone: () => void;
  onCancel: () => void;
}

/**
 * Renders RapidAuth's own setup steps inline: the password, the QR code with its
 * verification code, and the backup codes. Each piece calls the core server
 * actions itself, so the password, the secret and the codes never reach the chat.
 */
export function EnableTwoFactorSteps({
  locale,
  onDone,
  onCancel,
}: EnableTwoFactorStepsProps): React.JSX.Element {
  const { secureCard } = agentMessages[locale];
  const { step, totpURI, backupCodes, receiveSetupData, showBackupCodes, backToPassword } =
    useTwoFactorSetupSteps();
  const copy = secureCard.steps[step];

  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <h3 className="text-[14.5px] font-medium">{copy.title}</h3>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{copy.description}</p>
      </div>

      {step === 'password' ? (
        <PasswordStepForm onSuccess={receiveSetupData} onCancel={onCancel} />
      ) : null}

      {step === 'scan' ? (
        <>
          <QRCodeStep totpURI={totpURI} />
          <VerifyCodeForm onSuccess={showBackupCodes} onBack={backToPassword} />
        </>
      ) : null}

      {step === 'backup' ? <BackupCodesStep backupCodes={backupCodes} onComplete={onDone} /> : null}
    </div>
  );
}
