import { redirect } from 'next/navigation';
import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from '@/components/dashboard/page-header';
import { getSession } from '@/lib/auth';
import { getRequestLocale } from '@/lib/i18n/server';
import { prisma } from '@/lib/prisma';
import type { DashboardViewMode } from './actions/conversations';
import { AgentKeysContent } from './components/agent-keys-content';
import { readAgentKeysPageState } from './keys/read-provider-keys';
import { agentMessages } from './messages';

/**
 * Renders the AI Agent dashboard page with gateway status, dashboard view toggle,
 * and provider key management for the authenticated user.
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
    userRow?.dashboardView === 'agent' ? 'agent' : 'dashboard';
  const { page } = agentMessages[locale];

  return (
    <>
      <PageHeader>
        <PageHeaderTitle>{page.title}</PageHeaderTitle>
        <PageHeaderDescription>{page.description}</PageHeaderDescription>
      </PageHeader>
      <AgentKeysContent locale={locale} initialState={state} dashboardView={dashboardView} />
    </>
  );
}
