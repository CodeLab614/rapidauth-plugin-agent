import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { SecureCardKind } from '../../../../chat/secure-cards';
import type { SecureCardStatus } from '../types';

// Cards whose result changes server-rendered data (the next message's tool catalog or the header avatar).
const REFRESHING_CARDS: readonly SecureCardKind[] = [
  'enableTwoFactor',
  'disableTwoFactor',
  'uploadAvatar',
];

// State and transitions of one secure card.
export interface SecureCardStatusHandle {
  status: SecureCardStatus;
  complete: () => void;
  cancel: () => void;
}

/**
 * Tracks whether a secure card is open, done or cancelled. Finishing a card that
 * changes server-rendered data refreshes the route, so the next chat message
 * gets the right action catalog and the header shows the new avatar.
 */
export function useSecureCardStatus(card: SecureCardKind): SecureCardStatusHandle {
  const router = useRouter();
  const [status, setStatus] = useState<SecureCardStatus>('open');

  const complete = useCallback(() => {
    setStatus('done');
    if (REFRESHING_CARDS.includes(card)) {
      router.refresh();
    }
  }, [card, router]);

  const cancel = useCallback(() => {
    setStatus('cancelled');
  }, []);

  return { status, complete, cancel };
}
