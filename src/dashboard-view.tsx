import type * as React from 'react';
import { getSession } from '@/lib/auth';
import type { Locale } from '@/lib/i18n/locale';
import type {
  DashboardViewContribution,
  DashboardViewShellProps,
} from '@/lib/plugins/dashboard-view-types';
import { prisma } from '@/lib/prisma';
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
 * Server Component shell for the alternative AI Agent dashboard view, loading
 * safe workspace state before hydrating the client workspace shell.
 */
async function Shell({
  children,
  user,
  locale,
}: DashboardViewShellProps): Promise<React.JSX.Element> {
  const session = await getSession();
  const workspaceState = session?.user?.id
    ? await readAgentWorkspaceState(session.user.id)
    : FALLBACK_WORKSPACE_STATE;
  const resolvedLocale: Locale = locale === 'es' ? 'es' : 'en';

  return (
    <AgentWorkspaceShell user={user} locale={resolvedLocale} initialState={workspaceState}>
      {children}
    </AgentWorkspaceShell>
  );
}

// Alternative dashboard view contribution for the AI Agent plugin.
export default {
  isActive,
  Shell,
} satisfies DashboardViewContribution;
