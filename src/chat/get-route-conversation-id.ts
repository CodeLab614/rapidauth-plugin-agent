import { CONVERSATION_ROUTE_PREFIX } from './get-conversation-path';

/**
 * Reads the conversation id from a conversation route, or returns null on any
 * other path, so the agent view knows which saved chat the URL opens.
 */
export function getRouteConversationId(pathname: string): string | null {
  if (!pathname.startsWith(CONVERSATION_ROUTE_PREFIX)) {
    return null;
  }
  const segment = pathname.slice(CONVERSATION_ROUTE_PREFIX.length);
  if (segment.length === 0 || segment.includes('/')) {
    return null;
  }
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}
