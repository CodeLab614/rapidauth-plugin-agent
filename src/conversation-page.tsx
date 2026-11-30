import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import agentDashboardView from './dashboard-view';

// Agent settings page, where people without the agent view active are sent.
const AGENT_SETTINGS_PATH = '/dashboard/extensions/agent';

/**
 * Route of one saved conversation. In the agent view the workspace draws the
 * conversation around this page, so it renders nothing; without the agent view
 * it sends the person to the agent settings.
 */
export default async function ConversationPage(): Promise<null> {
  const session = await getSession();
  if (!session) {
    redirect('/auth/login');
  }
  if (!(await agentDashboardView.isActive({ id: session.user.id }))) {
    redirect(AGENT_SETTINGS_PATH);
  }
  return null;
}
