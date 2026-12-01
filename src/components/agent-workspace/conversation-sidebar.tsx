'use client';

import type * as React from 'react';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Activity, KeyRound, MessageSquare, SquarePen } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  AppSidebar,
  AppSidebarFooter,
  AppSidebarHeader,
  AppSidebarItem,
  AppSidebarNav,
  AppSidebarThemeSelector,
} from '@/components/dashboard/app-sidebar';
import { Sidebar, useSidebar } from '@/components/ui/sidebar';
import type { Locale } from '@/lib/i18n/locale';
import type { ConversationSummary } from '../../actions/conversations';
import { getConversationPath } from '../../chat/get-conversation-path';
import { agentMessages } from '../../messages';

// Dashboard home, which is the new-chat screen while the agent view is active.
const NEW_CHAT_PATH = '/dashboard';

// Agent settings page with the provider keys.
const AGENT_SETTINGS_PATH = '/dashboard/extensions/agent';

// Lets a long conversation title shrink and end with an ellipsis inside AppSidebarItem.
const TRUNCATED_ITEM_CLASS = '[&>[data-sidebar-fade]]:min-w-0 [&>[data-sidebar-fade]]:truncate';

// Props of the agent view sidebar.
export interface ConversationSidebarProps {
  locale: Locale;
  conversations: ConversationSummary[];
  hasAdminAccess?: boolean;
}

/**
 * Sidebar of the agent view, built from RapidAuth's own AppSidebar pieces: the
 * brand with its collapse button, a new-chat item, one AppSidebarItem per
 * saved conversation (each has its own route, so the current one is marked),
 * and the provider keys link with the theme selector at the bottom. Like the
 * dashboard navigation, it renders inside the mobile sheet below 768 px and
 * closes it after a link is followed.
 */
export function ConversationSidebar({
  locale,
  conversations,
  hasAdminAccess = false,
}: ConversationSidebarProps): React.JSX.Element {
  const copy = agentMessages[locale];
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const firstPathRef = useRef(true);

  useEffect(() => {
    if (firstPathRef.current) {
      firstPathRef.current = false;
      return;
    }
    setOpenMobile(false);
    // Only a new pathname closes the sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const panel = (
    <AppSidebar className={isMobile ? 'h-full w-full rounded-none' : undefined}>
      <AppSidebarHeader />
      <AppSidebarNav
        aria-label={copy.workspace.conversationsHeading}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <AppSidebarItem href={NEW_CHAT_PATH} exact icon={<SquarePen strokeWidth={1.5} />}>
          {copy.workspace.newChat}
        </AppSidebarItem>
        {conversations.map((item) => (
          <AppSidebarItem
            key={item.id}
            href={getConversationPath(item.id)}
            exact
            icon={<MessageSquare strokeWidth={1.5} />}
            className={TRUNCATED_ITEM_CLASS}
          >
            {item.title}
          </AppSidebarItem>
        ))}
      </AppSidebarNav>
      <AppSidebarFooter>
        {hasAdminAccess ? (
          <AppSidebarItem
            href="/dashboard/extensions/agent/performance"
            exact
            icon={<Activity strokeWidth={1.5} />}
          >
            {copy.performance.navigation}{' '}
            <Badge variant="secondary">{copy.performance.adminBadge}</Badge>
          </AppSidebarItem>
        ) : null}
        <AppSidebarItem href={AGENT_SETTINGS_PATH} exact icon={<KeyRound strokeWidth={1.5} />}>
          {copy.workspace.providerKeys}
        </AppSidebarItem>
        <AppSidebarThemeSelector />
      </AppSidebarFooter>
    </AppSidebar>
  );

  return isMobile ? (
    <Sidebar>{panel}</Sidebar>
  ) : (
    <div className="hidden h-full md:flex">{panel}</div>
  );
}
