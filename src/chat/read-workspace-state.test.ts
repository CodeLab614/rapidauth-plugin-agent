import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentKeysPageState } from '../keys/read-provider-keys';
import { readAgentWorkspaceState } from './read-workspace-state';

const mocks = vi.hoisted(() => ({
  findUniqueUser: vi.fn(),
  findManyConversations: vi.fn(),
  findFirstCredential: vi.fn(),
  readAgentKeysPageState: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mocks.findUniqueUser,
    },
    agentConversation: {
      findMany: mocks.findManyConversations,
    },
    account: {
      findFirst: mocks.findFirstCredential,
    },
  },
}));

vi.mock('../keys/read-provider-keys', () => ({
  readAgentKeysPageState: mocks.readAgentKeysPageState,
}));

const readyKeysState: AgentKeysPageState = {
  gatewayStatus: 'ready',
  feedbackEnabled: true,
  gatewayFeatures: { feedback: true, performance: true, promptCache: true },
  missingVariables: [],
  gatewayVersion: '1.0.0',
  keys: [
    {
      id: 'key-1',
      provider: 'anthropic',
      last4: '4321',
      defaultModel: 'claude-sonnet-4-5',
      defaultModelName: 'Claude Sonnet 4.5',
      keyMismatch: false,
      updatedAt: '2026-11-29T04:00:00.000Z',
    },
  ],
};

describe('readAgentWorkspaceState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads dashboard view, gateway readiness, safe keys, and bounded conversations in parallel', async () => {
    const updatedAt = new Date('2026-11-29T06:00:00.000Z');
    mocks.findUniqueUser.mockResolvedValue({ dashboardView: 'agent' });
    mocks.findFirstCredential.mockResolvedValue({ id: 'account-1' });
    mocks.readAgentKeysPageState.mockResolvedValue(readyKeysState);
    mocks.findManyConversations.mockResolvedValue([
      {
        id: 'conv-1',
        title: 'Check recent users',
        provider: 'anthropic',
        model: 'claude-sonnet-4-5',
        updatedAt,
      },
    ]);

    const result = await readAgentWorkspaceState('user-1');

    expect(result).toEqual({
      dashboardView: 'agent',
      gatewayReady: true,
      feedbackEnabled: true,
      gatewayFeatures: { feedback: true, performance: true, promptCache: true },
      keys: readyKeysState.keys,
      conversations: [
        {
          id: 'conv-1',
          title: 'Check recent users',
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
          updatedAt: '2026-11-29T06:00:00.000Z',
        },
      ],
      hasPassword: true,
    });
    expect(mocks.findFirstCredential).toHaveBeenCalledWith({
      where: { userId: 'user-1', providerId: 'credential', password: { not: null } },
      select: { id: true },
    });
    expect(mocks.findUniqueUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { dashboardView: true },
    });
    expect(mocks.readAgentKeysPageState).toHaveBeenCalledWith('user-1', undefined);
    expect(mocks.findManyConversations).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: {
        id: true,
        title: true,
        provider: true,
        model: true,
        updatedAt: true,
      },
    });
  });

  it('defaults dashboardView to dashboard and gatewayReady to false when unavailable', async () => {
    mocks.findUniqueUser.mockResolvedValue(null);
    mocks.findFirstCredential.mockResolvedValue(null);
    mocks.readAgentKeysPageState.mockResolvedValue({
      gatewayStatus: 'unreachable',
      feedbackEnabled: false,
      gatewayFeatures: { feedback: false, performance: false, promptCache: false },
      missingVariables: [],
      gatewayVersion: null,
      keys: [],
    });
    mocks.findManyConversations.mockResolvedValue([]);

    const options = {
      env: { AGENT_GATEWAY_URL: 'https://gateway.example.com' },
    };
    const result = await readAgentWorkspaceState('user-2', options);

    expect(result).toEqual({
      dashboardView: 'dashboard',
      gatewayReady: false,
      feedbackEnabled: false,
      gatewayFeatures: { feedback: false, performance: false, promptCache: false },
      keys: [],
      conversations: [],
      hasPassword: false,
    });
    expect(mocks.readAgentKeysPageState).toHaveBeenCalledWith('user-2', options);
  });
});
