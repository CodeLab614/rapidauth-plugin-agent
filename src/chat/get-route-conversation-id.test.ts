import { describe, expect, it } from 'vitest';
import { getRouteConversationId } from './get-route-conversation-id';

describe('chat/get-route-conversation-id', () => {
  it('reads and decodes the id of a conversation route', () => {
    expect(getRouteConversationId('/dashboard/extensions/agent/chat/conv-1')).toBe('conv-1');
    expect(getRouteConversationId('/dashboard/extensions/agent/chat/a%20b')).toBe('a b');
  });

  it('returns null for other paths, empty or nested segments and broken encoding', () => {
    expect(getRouteConversationId('/dashboard')).toBeNull();
    expect(getRouteConversationId('/dashboard/extensions/agent/chat/')).toBeNull();
    expect(getRouteConversationId('/dashboard/extensions/agent/chat/a/b')).toBeNull();
    expect(getRouteConversationId('/dashboard/extensions/agent/chat/%E0%A4%A')).toBeNull();
  });
});
