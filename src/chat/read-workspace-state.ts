import { prisma } from '@/lib/prisma';
import type { ConversationSummary, DashboardViewMode } from '../actions/conversations';
import { readAgentKeysPageState } from '../keys/read-provider-keys';
import type { ProviderKeySummary, ReadAgentKeysPageStateOptions } from '../keys/read-provider-keys';
import { readHasPassword } from './read-has-password';

// Maximum number of recent conversations loaded into the workspace sidebar.
const MAX_WORKSPACE_CONVERSATIONS = 50;

// Stored User.dashboardView value indicating the AI Agent workspace is active.
const AGENT_DASHBOARD_VIEW: DashboardViewMode = 'agent';

// Serializable workspace state passed from the server shell to the client agent workspace.
export interface AgentWorkspaceState {
  dashboardView: DashboardViewMode;
  gatewayReady: boolean;
  feedbackEnabled: boolean;
  gatewayFeatures: { feedback: boolean; performance: boolean; promptCache: boolean };
  keys: ProviderKeySummary[];
  conversations: ConversationSummary[];
  // The user has a credential account with a password (social-only accounts do not).
  hasPassword: boolean;
}

/**
 * Loads the signed-in user's dashboard view preference, safe provider key summaries,
 * gateway availability, and bounded recent conversations in parallel without ever
 * selecting encrypted key ciphertexts.
 */
export async function readAgentWorkspaceState(
  userId: string,
  options?: ReadAgentKeysPageStateOptions,
): Promise<AgentWorkspaceState> {
  const [userRow, keysState, conversationRows, hasPassword] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { dashboardView: true },
    }),
    readAgentKeysPageState(userId, options),
    prisma.agentConversation.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: MAX_WORKSPACE_CONVERSATIONS,
      select: {
        id: true,
        title: true,
        provider: true,
        model: true,
        updatedAt: true,
      },
    }),
    readHasPassword(userId),
  ]);

  return {
    dashboardView: userRow?.dashboardView === AGENT_DASHBOARD_VIEW ? 'agent' : 'dashboard',
    gatewayReady: keysState.gatewayStatus === 'ready',
    feedbackEnabled: keysState.feedbackEnabled,
    gatewayFeatures: keysState.gatewayFeatures,
    keys: keysState.keys,
    conversations: conversationRows.map((row) => ({
      id: row.id,
      title: row.title,
      provider: row.provider,
      model: row.model,
      updatedAt: row.updatedAt.toISOString(),
    })),
    hasPassword,
  };
}
