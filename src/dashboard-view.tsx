import type * as React from 'react';
import { cookies } from 'next/headers';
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
import { AgentDashboardShell } from './components/agent-workspace/agent-dashboard-shell';

// Preference value stored on User.dashboardView when the agent view is active.
const AGENT_DASHBOARD_VIEW = 'agent';

// Empty fallback state used if Shell renders without an active server session.
const FALLBACK_WORKSPACE_STATE: AgentWorkspaceState = {
  dashboardView: 'agent',
  gatewayReady: false,
  feedbackEnabled: false,
  gatewayFeatures: { feedback: false, performance: false, promptCache: false },
  keys: [],
  conversations: [],
  hasPassword: false,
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
 * Server Component shell for the AI Agent dashboard view. The whole layout
 * changes: the main dashboard sidebar is replaced by the conversations sidebar
 * (RapidAuth's AppSidebar), while the header, command palette and theme stay
 * RapidAuth's own. It loads the workspace state and the shell data on the server.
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
    <AgentDashboardShell
      user={user}
      version={packageJson.version}
      hasAdminAccess={hasAdminAccess}
      monitorOff={getMonitorMode() === 'off'}
      pluginNavigation={getPluginNavigationItems(resolvedLocale, session)}
      defaultSidebarOpen={readSidebarOpen(cookieStore.get(SIDEBAR_STATE_COOKIE)?.value)}
      locale={resolvedLocale}
      initialState={workspaceState}
    >
      {children}
    </AgentDashboardShell>
  );
}

// Alternative dashboard view contribution for the AI Agent plugin.
export default {
  isActive,
  Shell,
} satisfies DashboardViewContribution;
