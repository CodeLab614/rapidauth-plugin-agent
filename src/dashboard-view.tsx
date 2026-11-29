import type {
  DashboardViewContribution,
  DashboardViewShellProps,
} from '@/lib/plugins/dashboard-view-types';
import { prisma } from '@/lib/prisma';

// Preference value stored on User.dashboardView when the agent view is active.
const AGENT_DASHBOARD_VIEW = 'agent';

/** Tells whether the signed-in user selected the agent dashboard view. */
async function isActive(user: { id: string }): Promise<boolean> {
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { dashboardView: true },
  });
  return row?.dashboardView === AGENT_DASHBOARD_VIEW;
}

/** Placeholder agent workspace shell until the full conversational shell is implemented. */
function Shell({ children }: DashboardViewShellProps) {
  return <div>{children}</div>;
}

// Alternative dashboard view contribution for the AI Agent plugin.
const agentDashboardView: DashboardViewContribution = {
  isActive,
  Shell,
};

export default agentDashboardView;
