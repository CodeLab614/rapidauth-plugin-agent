import type * as React from 'react';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentWorkspaceState } from './chat/read-workspace-state';
import type { AgentWorkspaceShell } from './components/agent-workspace/agent-workspace-shell';
import agentDashboardView from './dashboard-view';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  countProviderKeys: vi.fn(),
  getSession: vi.fn(),
  readAgentWorkspaceState: vi.fn(),
  captureShell: vi.fn<(props: ComponentProps<typeof AgentWorkspaceShell>) => void>(),
  captureDashboardShell: vi.fn<(props: Record<string, unknown>) => void>(),
  sidebarCookie: undefined as string | undefined,
  monitorMode: 'clickhouse',
  getPluginNavigationItems: vi.fn(() => [{ href: '/dashboard/extensions/agent', title: 'AI' }]),
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'sidebar_state' && mocks.sidebarCookie !== undefined
        ? { value: mocks.sidebarCookie }
        : undefined,
  }),
}));
vi.mock('@/lib/monitor/mode', () => ({ getMonitorMode: () => mocks.monitorMode }));
vi.mock('@/lib/plugins/get-navigation-items', () => ({
  getPluginNavigationItems: mocks.getPluginNavigationItems,
}));
vi.mock('@/components/dashboard', () => ({
  DashboardShell: (props: Record<string, unknown> & { children: React.ReactNode }) => {
    mocks.captureDashboardShell(props);
    const { children } = props;
    return <div data-testid="dashboard-shell">{children}</div>;
  },
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mocks.findUnique,
    },
    agentProviderKey: {
      count: mocks.countProviderKeys,
    },
  },
}));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('./chat/read-workspace-state', () => ({
  readAgentWorkspaceState: mocks.readAgentWorkspaceState,
}));
vi.mock('./components/agent-workspace/agent-workspace-shell', () => ({
  AgentWorkspaceShell: (props: ComponentProps<typeof AgentWorkspaceShell>) => {
    mocks.captureShell(props);
    const { children } = props;
    return <div data-testid="agent-workspace-shell">{children}</div>;
  },
}));

const sampleWorkspaceState: AgentWorkspaceState = {
  dashboardView: 'agent',
  gatewayReady: true,
  keys: [],
  conversations: [
    {
      id: 'conv-1',
      title: 'Workspace check',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      updatedAt: '2026-11-29T06:00:00.000Z',
    },
  ],
};

const sampleUser = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  role: 'user',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sidebarCookie = undefined;
  mocks.monitorMode = 'clickhouse';
});

it('returns true when the user dashboardView preference is agent and at least one provider key exists', async () => {
  mocks.findUnique.mockResolvedValue({ dashboardView: 'agent' });
  mocks.countProviderKeys.mockResolvedValue(1);

  await expect(agentDashboardView.isActive({ id: 'user-1' })).resolves.toBe(true);
  expect(mocks.findUnique).toHaveBeenCalledWith({
    where: { id: 'user-1' },
    select: { dashboardView: true },
  });
  expect(mocks.countProviderKeys).toHaveBeenCalledWith({
    where: { userId: 'user-1' },
  });
});

it('returns false when dashboardView is dashboard, the user row is missing, or no provider keys exist', async () => {
  mocks.findUnique.mockResolvedValueOnce({ dashboardView: 'dashboard' });
  mocks.countProviderKeys.mockResolvedValueOnce(1);
  mocks.findUnique.mockResolvedValueOnce(null);
  mocks.countProviderKeys.mockResolvedValueOnce(1);
  mocks.findUnique.mockResolvedValueOnce({ dashboardView: 'agent' });
  mocks.countProviderKeys.mockResolvedValueOnce(0);

  await expect(agentDashboardView.isActive({ id: 'user-1' })).resolves.toBe(false);
  await expect(agentDashboardView.isActive({ id: 'user-2' })).resolves.toBe(false);
  await expect(agentDashboardView.isActive({ id: 'user-3' })).resolves.toBe(false);
});

it('loads workspace state for the signed-in user and resolves supported locales', async () => {
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
  mocks.readAgentWorkspaceState.mockResolvedValue(sampleWorkspaceState);

  const element = await agentDashboardView.Shell({
    user: sampleUser,
    hasAdminAccess: false,
    locale: 'es',
    children: <section>Agent route</section>,
  });
  const html = renderToStaticMarkup(element);

  expect(html).toContain('data-testid="dashboard-shell"');
  expect(html).toContain('data-testid="agent-workspace-shell"');
  expect(html).toContain('<section>Agent route</section>');
  expect(mocks.readAgentWorkspaceState).toHaveBeenCalledWith('user-1');
  expect(mocks.getPluginNavigationItems).toHaveBeenCalledWith('es', { user: { id: 'user-1' } });
  expect(mocks.captureDashboardShell).toHaveBeenCalledWith(
    expect.objectContaining({
      user: sampleUser,
      hasAdminAccess: false,
      monitorOff: false,
      defaultSidebarOpen: true,
      version: expect.any(String),
      pluginNavigation: [{ href: '/dashboard/extensions/agent', title: 'AI' }],
    }),
  );
  expect(mocks.captureShell).toHaveBeenCalledWith(
    expect.objectContaining({
      locale: 'es',
      initialState: sampleWorkspaceState,
    }),
  );
});

it('falls back to empty workspace state and English locale when session is missing or locale is unsupported', async () => {
  mocks.getSession.mockResolvedValue(null);
  mocks.sidebarCookie = 'false';
  mocks.monitorMode = 'off';

  const element = await agentDashboardView.Shell({
    user: sampleUser,
    hasAdminAccess: false,
    locale: 'fr',
    children: <section>Fallback route</section>,
  });
  const html = renderToStaticMarkup(element);

  expect(html).toContain('<section>Fallback route</section>');
  expect(mocks.readAgentWorkspaceState).not.toHaveBeenCalled();
  expect(mocks.captureDashboardShell).toHaveBeenCalledWith(
    expect.objectContaining({ monitorOff: true, defaultSidebarOpen: false }),
  );
  expect(mocks.captureShell).toHaveBeenCalledWith(
    expect.objectContaining({
      locale: 'en',
      initialState: {
        dashboardView: 'agent',
        gatewayReady: false,
        keys: [],
        conversations: [],
      },
    }),
  );
});
