import type * as React from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getSessionActionRole } from '@/lib/action-catalog/get-session-action-role';
import { getRequestLocale } from '@/lib/i18n/server';
import { AgentPerformance } from './components/agent-performance/agent-performance';
import { readPerformanceAction } from './actions/read-performance';

// Search parameters accepted by the performance page route.
interface PerformancePageSearchParams {
  range?: string | string[];
}

/**
 * Admin-only performance page mounted inside the agent dashboard view.
 * Requires a session with the same full-admin checks as dashboard actions.
 */
export default async function PerformancePage({
  searchParams,
}: {
  searchParams?: Promise<PerformancePageSearchParams>;
}): Promise<React.JSX.Element> {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect('/auth/login');
  }
  if ((await getSessionActionRole(session)) !== 'admin') {
    redirect('/dashboard/extensions/agent');
  }
  const params = (await searchParams) ?? {};
  const result = await readPerformanceAction(params.range);
  if (result.status === 'forbidden') {
    redirect('/dashboard/extensions/agent');
  }
  return <AgentPerformance locale={await getRequestLocale()} initialResult={result} />;
}
