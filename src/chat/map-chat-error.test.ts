import { describe, expect, it } from 'vitest';
import { agentMessages } from '../messages';
import { mapChatErrorMessage } from './map-chat-error';

describe('mapChatErrorMessage', () => {
  it.each([
    ['UNAUTHORIZED', agentMessages.en.errors.unauthorized],
    ['FORBIDDEN', agentMessages.en.errors.inactive],
    ['INVALID_REQUEST', agentMessages.en.errors.invalid],
    ['GATEWAY_NOT_CONFIGURED', agentMessages.en.errors.gatewayNotConfigured],
    ['CONVERSATION_NOT_FOUND', agentMessages.en.errors.conversationNotFound],
    ['NO_PROVIDER_KEY', agentMessages.en.workspace.noKeysTitle],
    ['INVALID_KEY', agentMessages.en.errors.invalidKey],
    ['DECRYPT_FAILED', agentMessages.en.errors.decryptFailed],
    ['PROVIDER_UNAVAILABLE', agentMessages.en.errors.providerUnavailable],
    ['GATEWAY_UNREACHABLE', agentMessages.en.errors.gatewayUnreachable],
  ] as const)('maps %s to its localized English message', (code, expected) => {
    expect(mapChatErrorMessage('en', code)).toBe(expected);
  });

  it('falls back to the localized stream error message for unknown or missing codes', () => {
    expect(mapChatErrorMessage('es', 'SOMETHING_ELSE')).toBe(
      agentMessages.es.chat.streamErrorFallback,
    );
    expect(mapChatErrorMessage('en', null)).toBe(agentMessages.en.chat.streamErrorFallback);
    expect(mapChatErrorMessage('en')).toBe(agentMessages.en.chat.streamErrorFallback);
  });
});
