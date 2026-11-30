import { useCallback, useState } from 'react';
import type { SecureCardKind } from '../../../../chat/secure-cards';
import type { OpenSecureCard } from '../types';

// Open secure cards and the way to add one from a `secure-card` stream event.
export interface SecureCardsHandle {
  cards: OpenSecureCard[];
  openCard: (toolCallId: string, card: SecureCardKind) => void;
}

/**
 * Keeps the secure cards opened during the conversation, ignoring a repeated
 * event for the same tool call. Cards are ephemeral: they are never persisted.
 */
export function useSecureCards(): SecureCardsHandle {
  const [cards, setCards] = useState<OpenSecureCard[]>([]);

  const openCard = useCallback((toolCallId: string, card: SecureCardKind) => {
    setCards((previous) =>
      previous.some((item) => item.toolCallId === toolCallId)
        ? previous
        : [...previous, { toolCallId, card }],
    );
  }, []);

  return { cards, openCard };
}
