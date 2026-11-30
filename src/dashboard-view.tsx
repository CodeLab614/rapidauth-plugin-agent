import type * as React from 'react';
import { cookies } from 'next/headers';
import { DashboardShell } from '@/components/dashboard';
import { SIDEBAR_STATE_COOKIE, readSidebarOpen } from '@/helpers/read-sidebar-open';
import { getSession } from '@/lib/auth';
import type { Locale } from '@/lib/i18n/locale';
import { getMonitorMode } from '@/lib/monitor/mode';
import type {
  DashboardViewContribution,
  DashboardViewShellProps,
} from '@/lib/plugins/dashboard-view-types';
import { getPluginNavigationItems } from '@/lib/plugins/get-navigation-items';
import { prisma } from '@/lib/prisma';
import packageJson from '@/package.json';
import { readAgentWorkspaceState } from './chat/read-workspace-state';
import type { AgentWorkspaceState } from './chat/read-workspace-state';
import { AgentWorkspaceShell } from './components/agent-workspace/agent-workspace-shell';

// Preference value stored on User.dashboardView when the agent view is active.
const AGENT_DASHBOARD_VIEW = 'agent';

// Empty fallback state used if Shell renders without an active server session.
const FALLBACK_WORKSPACE_STATE: AgentWorkspaceState = {
  dashboardView: 'agent',
  gatewayReady: false,
  keys: [],
  conversations: [],
};

/**
 * Tells whether the signed-in user selected the agent dashboard view and has at
 * least one connected provider key ready to use.
 */
async function isActive(user: { id: string }): Promise<boolean> {
  const [row, providerCount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: { dashboardView: true },
    }),
    prisma.agentProviderKey.count({
      where: { userId: user.id },
    }),
  ]);
  return row?.dashboardView === AGENT_DASHBOARD_VIEW && providerCount > 0;
}

/**
 * Server Component shell for the AI Agent dashboard view. It keeps RapidAuth's
 * own `DashboardShell` (sidebar, breadcrumb, command palette, account menu and
 * theme) so the agent looks like the rest of the dashboard, and swaps only the
 * `/dashboard` home for the conversational workspace.
 */
async function Shell({
  children,
  user,
  hasAdminAccess,
  locale,
}: DashboardViewShellProps): Promise<React.JSX.Element> {
  const session = await getSession();
  const resolvedLocale: Locale = locale === 'es' ? 'es' : 'en';
  const [workspaceState, cookieStore] = await Promise.all([
    session?.user?.id
      ? readAgentWorkspaceState(session.user.id)
      : Promise.resolve(FALLBACK_WORKSPACE_STATE),
    cookies(),
  ]);

  return (
    <DashboardShell
      user={user}
      version={packageJson.version}
      hasAdminAccess={hasAdminAccess}
      monitorOff={getMonitorMode() === 'off'}
      defaultSidebarOpen={readSidebarOpen(cookieStore.get(SIDEBAR_STATE_COOKIE)?.value)}
      pluginNavigation={getPluginNavigationItems(resolvedLocale, session)}
    >
      <AgentWorkspaceShell locale={resolvedLocale} initialState={workspaceState}>
        {children}
      </AgentWorkspaceShell>
    </DashboardShell>
  );
}

// Alternative dashboard view contribution for the AI Agent plugin.
export default {
  isActive,
  Shell,
} satisfies DashboardViewContribution;
