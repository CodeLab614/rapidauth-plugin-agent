import type { Locale } from '@/lib/i18n/locale';
import { agentMessages } from '../messages';

/**
 * Maps an HTTP or SSE chat error code into a localized user-facing message
 * without exposing raw server error details.
 */
export function mapChatErrorMessage(locale: Locale, code?: string | null): string {
  const copy = agentMessages[locale];

  switch (code) {
    case 'UNAUTHORIZED':
      return copy.errors.unauthorized;
    case 'FORBIDDEN':
      return copy.errors.inactive;
    case 'INVALID_REQUEST':
      return copy.errors.invalid;
    case 'GATEWAY_NOT_CONFIGURED':
      return copy.errors.gatewayNotConfigured;
    case 'CONVERSATION_NOT_FOUND':
      return copy.errors.conversationNotFound;
    case 'NO_PROVIDER_KEY':
      return copy.workspace.noKeysTitle;
    case 'INVALID_KEY':
      return copy.errors.invalidKey;
    case 'DECRYPT_FAILED':
      return copy.errors.decryptFailed;
    case 'PROVIDER_UNAVAILABLE':
      return copy.errors.providerUnavailable;
    case 'GATEWAY_UNREACHABLE':
      return copy.errors.gatewayUnreachable;
    default:
      return copy.chat.streamErrorFallback;
  }
}
