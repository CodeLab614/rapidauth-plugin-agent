import type { ChatToolDefinition } from '../gateway/chat-stream';
import {
  type AccountSecurity,
  getSecureCardKind,
  getSecureCardToolDefinitions,
  type SecureCardKind,
} from './secure-cards';

// Secure card tools offered in one chat turn and the lookup that only accepts them.
export interface OfferedSecureCards {
  definitions: ChatToolDefinition[];
  getCard: (toolName: string) => SecureCardKind | null;
}

/**
 * Builds the secure cards a chat turn offers from the account's live security
 * state. `getCard` returns null for any other `ui_` tool, so a stale call (for
 * example enabling 2FA that is already on) is refused instead of opening a card.
 */
export function getOfferedSecureCards(security: AccountSecurity): OfferedSecureCards {
  const definitions = getSecureCardToolDefinitions(security);
  const offered = new Set(definitions.map((tool) => tool.name));
  return {
    definitions,
    getCard: (toolName) => (offered.has(toolName) ? getSecureCardKind(toolName) : null),
  };
}
