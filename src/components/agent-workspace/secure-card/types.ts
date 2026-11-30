import type { Locale } from '@/lib/i18n/locale';
import type { SecureCardKind } from '../../../chat/secure-cards';

// What the secure cards need to know about the signed-in user.
export interface SecureCardUser {
  name: string;
  avatar?: string;
  // The account has a password (social-only accounts do not).
  hasPassword: boolean;
}

// Lifecycle of one secure card: waiting for the user, finished or dismissed.
export type SecureCardStatus = 'open' | 'done' | 'cancelled';

// One secure card the model asked to open, keyed by the tool call that opened it.
export interface OpenSecureCard {
  toolCallId: string;
  card: SecureCardKind;
}

// Props accepted by one inline secure card.
export interface SecureCardProps {
  locale: Locale;
  card: SecureCardKind;
  user: SecureCardUser;
}

// Props accepted by the body that renders the core piece of a secure card.
export interface SecureCardBodyProps {
  locale: Locale;
  card: SecureCardKind;
  user: SecureCardUser;
  onDone: () => void;
  onCancel: () => void;
}
