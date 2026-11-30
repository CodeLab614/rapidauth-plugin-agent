// Route prefix of one saved conversation in the agent view (a plugin page with a dynamic segment).
export const CONVERSATION_ROUTE_PREFIX = '/dashboard/extensions/agent/chat/';

/**
 * Builds the route of a saved conversation, so the sidebar links to it and
 * RapidAuth's AppSidebarItem marks it as the current page.
 */
export function getConversationPath(conversationId: string): string {
  return `${CONVERSATION_ROUTE_PREFIX}${encodeURIComponent(conversationId)}`;
}
