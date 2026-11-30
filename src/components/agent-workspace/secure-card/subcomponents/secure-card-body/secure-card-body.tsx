'use client';

import type * as React from 'react';
import {
  AccountDeletionForm,
  AvatarRow,
  ChangePasswordForm,
  Disable2FAForm,
} from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { agentMessages } from '../../../../../messages';
import type { SecureCardBodyProps } from '../../types';
import { EnableTwoFactorSteps } from '../enable-two-factor-steps';

/**
 * Renders the RapidAuth piece behind one secure card. Every piece runs its own
 * core server action, so what the user types or uploads goes from the browser
 * straight to RapidAuth and never through the model, the gateway or the history.
 */
export function SecureCardBody({
  locale,
  card,
  user,
  onDone,
  onCancel,
}: SecureCardBodyProps): React.JSX.Element {
  if (card === 'enableTwoFactor') {
    return <EnableTwoFactorSteps locale={locale} onDone={onDone} onCancel={onCancel} />;
  }
  if (card === 'disableTwoFactor') {
    return <Disable2FAForm onSuccess={onDone} onCancel={onCancel} />;
  }
  if (card === 'changePassword') {
    return <ChangePasswordForm onSuccess={onDone} onCancel={onCancel} />;
  }
  if (card === 'uploadAvatar') {
    return (
      <div className="flex flex-col gap-3">
        <AvatarRow name={user.name} initialAvatar={user.avatar} onChange={onDone} />
        <div className="flex justify-end">
          <Button type="button" variant="piece" size="lg" onClick={onCancel}>
            {agentMessages[locale].secureCard.closeButton}
          </Button>
        </div>
      </div>
    );
  }
  // After the account is removed the core action redirects to /account-deleted itself.
  return (
    <AccountDeletionForm hasPassword={user.hasPassword} onSuccess={onDone} onCancel={onCancel} />
  );
}
