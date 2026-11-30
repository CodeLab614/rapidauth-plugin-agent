import { describe, expect, it } from 'vitest';
import { CONVERSATION_ROUTE_PREFIX, getConversationPath } from './get-conversation-path';

describe('chat/get-conversation-path', () => {
  it('builds the conversation route under the plugin namespace and encodes the id', () => {
    expect(CONVERSATION_ROUTE_PREFIX).toBe('/dashboard/extensions/agent/chat/');
    expect(getConversationPath('conv-1')).toBe('/dashboard/extensions/agent/chat/conv-1');
    expect(getConversationPath('a b')).toBe('/dashboard/extensions/agent/chat/a%20b');
  });
});
