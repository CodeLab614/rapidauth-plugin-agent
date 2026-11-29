import { redirect } from 'next/navigation';
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
} from '@/components/dashboard/page-header';
import { StatusBadge } from '@/components/status-badge';
import { getSession } from '@/lib/auth';
import { getRequestLocale } from '@/lib/i18n/server';
import { prisma } from '@/lib/prisma';
import type { DashboardViewMode } from './actions/conversations';
import { AgentKeysContent } from './components/agent-keys-content';
import { readAgentKeysPageState } from './keys/read-provider-keys';
import { agentMessages } from './messages';

/**
 * Renders the AI Agent dashboard page with gateway status in the header,
 * dashboard view switcher, and provider key management for the signed-in user.
 */
export default async function AgentPage() {
  const session = await getSession();
  if (!session) {
    redirect('/auth/login');
  }

  const [locale, state, userRow] = await Promise.all([
    getRequestLocale(),
    readAgentKeysPageState(session.user.id),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { dashboardView: true },
    }),
  ]);
  const dashboardView: DashboardViewMode =
    userRow?.dashboardView === 'agent' && state.keys.length > 0 ? 'agent' : 'dashboard';
  const copy = agentMessages[locale];
  const gatewayReady = state.gatewayStatus === 'ready';
  const gatewayStatusLabel =
    gatewayReady && state.gatewayVersion
      ? `${copy.gateway.ready.title} · ${copy.gateway.version.replace('{version}', state.gatewayVersion)}`
      : copy.gateway.ready.title;

  return (
    <>
      <PageHeader>
        <PageHeaderTitle>{copy.page.title}</PageHeaderTitle>
        <PageHeaderDescription>{copy.page.description}</PageHeaderDescription>
        {gatewayReady ? (
          <PageHeaderActions>
            <StatusBadge tone="success" variant="dot" label={gatewayStatusLabel} />
          </PageHeaderActions>
        ) : null}
      </PageHeader>
      <AgentKeysContent locale={locale} initialState={state} dashboardView={dashboardView} />
    </>
  );
}
