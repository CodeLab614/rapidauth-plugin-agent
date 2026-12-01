'use client';

import type * as React from 'react';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { UserCircle } from 'lucide-react';
import { signOut } from '@/actions/auth';
import { BreadcrumbItem } from '@/components/breadcrumb';
import { CommandPalette, Header } from '@/components/dashboard';
import type { NavItem } from '@/components/dashboard/app-sidebar';
import { useTranslations } from '@/components/i18n/hooks/use-translations';
import { SidebarProvider } from '@/components/ui/sidebar';
import { getNavigation } from '@/helpers/get-navigation';
import type { Locale } from '@/lib/i18n/locale';
import type { DashboardViewUser } from '@/lib/plugins/dashboard-view-types';
import type { PluginNavigationItem } from '@/lib/plugins/types';
import { cn } from '@/lib/utils';
import type { ConversationSummary } from '../../actions/conversations';
import { getRouteConversationId } from '../../chat/get-route-conversation-id';
import type { AgentWorkspaceState } from '../../chat/read-workspace-state';
import { agentMessages } from '../../messages';
import { AgentWorkspaceShell } from './agent-workspace-shell';
import { ConversationSidebar } from './conversation-sidebar';

// Profile page, reachable from the command palette and named in the breadcrumb.
const PROFILE_PATH = '/dashboard/profile';

// Props of the agent view frame, computed by the server shell.
export interface AgentDashboardShellProps {
  user: DashboardViewUser;
  version: string;
  hasAdminAccess: boolean;
  monitorOff: boolean;
  pluginNavigation: readonly PluginNavigationItem[];
  defaultSidebarOpen: boolean;
  locale: Locale;
  initialState: AgentWorkspaceState;
  children: React.ReactNode;
}

/**
 * Frame of the agent view. The layout changes completely: the main dashboard
 * sidebar is gone and the only sidebar is the conversations one, built with
 * AppSidebar. The rest is RapidAuth's own frame (SidebarProvider, Header with
 * breadcrumb, Go to and account menu, CommandPalette), so every dashboard page
 * stays reachable with ⌘K.
 */
export function AgentDashboardShell({
  user,
  version,
  hasAdminAccess,
  monitorOff,
  pluginNavigation,
  defaultSidebarOpen,
  locale,
  initialState,
  children,
}: AgentDashboardShellProps): React.JSX.Element {
  const t = useTranslations();
  const pathname = usePathname();
  const [commandOpen, setCommandOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>(
    initialState.conversations,
  );

  const navigation = getNavigation(hasAdminAccess, monitorOff, t, pluginNavigation);
  const profile: NavItem = {
    title: t('dashboard.navigation.profile'),
    href: PROFILE_PATH,
    icon: UserCircle,
  };
  const pages = [...navigation.flatMap((section) => section.items), profile];
  const routeConversationId = getRouteConversationId(pathname);
  const routeConversation = conversations.find((item) => item.id === routeConversationId);
  const isPerformanceRoute = pathname === '/dashboard/extensions/agent/performance';
  let breadcrumbTail: React.ReactNode = null;
  if (routeConversation) {
    breadcrumbTail = <BreadcrumbItem>{routeConversation.title}</BreadcrumbItem>;
  } else if (isPerformanceRoute) {
    breadcrumbTail = (
      <BreadcrumbItem>{agentMessages[locale].performance.navigation}</BreadcrumbItem>
    );
  }

  const handleLogout = async () => {
    await signOut();
  };

  return (
    <SidebarProvider
      defaultOpen={defaultSidebarOpen}
      className="h-dvh min-h-0 overflow-hidden bg-frame p-3 md:gap-3"
    >
      <CommandPalette
        pages={pages}
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onLogout={handleLogout}
      />
      <ConversationSidebar
        locale={locale}
        conversations={conversations}
        hasAdminAccess={hasAdminAccess}
      />
      <main className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <Header
          sections={navigation}
          extraPages={[profile]}
          breadcrumbTail={breadcrumbTail}
          user={user}
          version={version}
          onLogout={handleLogout}
          onOpenCommand={() => setCommandOpen(true)}
        />
        <div className={cn('min-h-0 flex-1 overflow-y-auto', 'has-[[data-fill]]:overflow-hidden')}>
          <div
            className={cn(
              'flex min-h-full flex-col',
              'has-[[data-fill]]:h-full has-[[data-fill]]:min-h-0',
            )}
          >
            <AgentWorkspaceShell
              locale={locale}
              user={user}
              initialState={initialState}
              conversations={conversations}
              onConversationsChange={setConversations}
            >
              {children}
            </AgentWorkspaceShell>
          </div>
        </div>
      </main>
    </SidebarProvider>
  );
}
