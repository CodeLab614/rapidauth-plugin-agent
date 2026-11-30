import { describe, expect, it, vi } from 'vitest';
import {
  AccountDeletionForm,
  AvatarRow,
  ChangePasswordForm,
  Disable2FAForm,
} from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { agentMessages } from '../../../../../messages';
import { findAll } from '../../../../../testing/react-hook-runtime';
import { EnableTwoFactorSteps } from '../enable-two-factor-steps';
import { SecureCardBody } from './secure-card-body';

vi.mock('@/components/dashboard', () => ({
  AccountDeletionForm: () => null,
  AvatarRow: () => null,
  ChangePasswordForm: () => null,
  Disable2FAForm: () => null,
}));
vi.mock('@/components/ui/button', () => ({ Button: () => null }));
vi.mock('../enable-two-factor-steps', () => ({ EnableTwoFactorSteps: () => null }));

/** Reads the props of the first element of a type in a rendered tree. */
function propsOf<P = Record<string, unknown>>(root: unknown, type: unknown): P {
  return findAll(root as never, type)[0].props as P;
}

const user = { name: 'Ada', avatar: '/ada.png', hasPassword: false };
const onDone = vi.fn();
const onCancel = vi.fn();

describe('SecureCardBody', () => {
  it('renders the inline setup steps for enableTwoFactor', () => {
    const tree = SecureCardBody({ locale: 'en', card: 'enableTwoFactor', user, onDone, onCancel });
    expect(tree.type).toBe(EnableTwoFactorSteps);
    expect(tree.props).toMatchObject({ locale: 'en', onDone, onCancel });
  });

  it('renders the core pieces for the disable, password and deletion cards', () => {
    const disable = SecureCardBody({
      locale: 'en',
      card: 'disableTwoFactor',
      user,
      onDone,
      onCancel,
    });
    expect(disable.type).toBe(Disable2FAForm);
    expect(disable.props).toMatchObject({ onSuccess: onDone, onCancel });

    const password = SecureCardBody({
      locale: 'en',
      card: 'changePassword',
      user,
      onDone,
      onCancel,
    });
    expect(password.type).toBe(ChangePasswordForm);
    expect(password.props).toMatchObject({ onSuccess: onDone, onCancel });

    const deletion = SecureCardBody({
      locale: 'en',
      card: 'deleteAccount',
      user,
      onDone,
      onCancel,
    });
    expect(deletion.type).toBe(AccountDeletionForm);
    expect(deletion.props).toMatchObject({ hasPassword: false, onSuccess: onDone, onCancel });
  });

  it('renders the avatar row with the user and a close button', () => {
    const tree = SecureCardBody({ locale: 'es', card: 'uploadAvatar', user, onDone, onCancel });
    expect(propsOf(tree, AvatarRow)).toMatchObject({
      name: 'Ada',
      initialAvatar: '/ada.png',
      onChange: onDone,
    });
    const close = propsOf<{ onClick: () => void; children: string }>(tree, Button);
    expect(close.onClick).toBe(onCancel);
    expect(close.children).toBe(agentMessages.es.secureCard.closeButton);
  });
});
