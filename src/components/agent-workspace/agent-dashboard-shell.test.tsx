import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BreadcrumbItem } from '@/components/breadcrumb';
import { CommandPalette, Header } from '@/components/dashboard';
import { SidebarProvider } from '@/components/ui/sidebar';
import type { ConversationSummary } from '../../actions/conversations';
import type { AgentWorkspaceState } from '../../chat/read-workspace-state';
import { findAll, mountComponent } from '../../testing/react-hook-runtime';
import { AgentDashboardShell } from './agent-dashboard-shell';
import { AgentWorkspaceShell } from './agent-workspace-shell';
import { ConversationSidebar } from './conversation-sidebar';

const mocks = vi.hoisted(() => ({
  pathname: '/dashboard',
  signOut: vi.fn(),
  getNavigation: vi.fn(),
}));

vi.mock('react', async () => (await import('../../testing/react-hook-runtime')).reactMock);
vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname }));
vi.mock('@/actions/auth', () => ({ signOut: mocks.signOut }));
vi.mock('@/components/breadcrumb', () => ({ BreadcrumbItem: () => null }));
vi.mock('@/components/dashboard', () => ({ CommandPalette: () => null, Header: () => null }));
vi.mock('@/components/i18n/hooks/use-translations', () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock('@/components/ui/sidebar', () => ({ SidebarProvider: () => null }));
vi.mock('@/helpers/get-navigation', () => ({ getNavigation: mocks.getNavigation }));
vi.mock('./agent-workspace-shell', () => ({ AgentWorkspaceShell: () => null }));
vi.mock('./conversation-sidebar', () => ({ ConversationSidebar: () => null }));

const conversation: ConversationSummary = {
  id: 'conv-1',
  title: 'Workspace summary',
  provider: 'anthropic',
  model: 'claude-sonnet-4-5',
  updatedAt: '2026-11-29T05:00:00.000Z',
};

const initialState: AgentWorkspaceState = {
  dashboardView: 'agent',
  gatewayReady: true,
  feedbackEnabled: true,
  gatewayFeatures: { feedback: true, performance: true, promptCache: true },
  keys: [],
  conversations: [conversation],
  hasPassword: true,
};

const homeItem = { title: 'Home', href: '/dashboard', icon: () => null };

/** Mounts the frame on the current mocked route. */
function mount() {
  const hook = mountComponent(AgentDashboardShell, {
    user: { name: 'Ada', email: 'ada@example.com', role: 'user' },
    version: '2.12.0',
    hasAdminAccess: false,
    monitorOff: true,
    pluginNavigation: [],
    defaultSidebarOpen: false,
    locale: 'es' as const,
    initialState,
    children: 'Page content',
  });
  const props = <T,>(type: unknown) => findAll(hook.current, type)[0].props as T;
  return { hook, props };
}

describe('AgentDashboardShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = '/dashboard';
    mocks.getNavigation.mockReturnValue([{ title: 'Main', items: [homeItem] }]);
  });

  it('composes the provider, palette, conversations sidebar, header and workspace', () => {
    const { props } = mount();

    expect(props<ComponentProps<typeof SidebarProvider>>(SidebarProvider).defaultOpen).toBe(false);
    expect(props<ComponentProps<typeof ConversationSidebar>>(ConversationSidebar)).toMatchObject({
      locale: 'es',
      conversations: [conversation],
    });
    const workspace = props<ComponentProps<typeof AgentWorkspaceShell>>(AgentWorkspaceShell);
    expect(workspace).toMatchObject({
      locale: 'es',
      initialState,
      conversations: [conversation],
      children: 'Page content',
    });
    expect(mocks.getNavigation).toHaveBeenCalledWith(false, true, expect.any(Function), []);
  });

  it('lists every navigation page plus the profile in the command palette', () => {
    const { props } = mount();
    const palette = props<ComponentProps<typeof CommandPalette>>(CommandPalette);
    expect(palette.pages.map((page) => page.href)).toEqual(['/dashboard', '/dashboard/profile']);
    expect(palette.open).toBe(false);

    const header = props<ComponentProps<typeof Header>>(Header);
    expect(header.extraPages?.[0]).toMatchObject({ href: '/dashboard/profile' });
    expect(header.version).toBe('2.12.0');
  });

  it('opens the command palette from the header and signs out from either place', async () => {
    const { hook, props } = mount();
    props<ComponentProps<typeof Header>>(Header).onOpenCommand?.();
    expect(props<ComponentProps<typeof CommandPalette>>(CommandPalette).open).toBe(true);
    expect(hook.current).toBeTruthy();

    await props<ComponentProps<typeof Header>>(Header).onLogout?.();
    await props<ComponentProps<typeof CommandPalette>>(CommandPalette).onLogout?.();
    expect(mocks.signOut).toHaveBeenCalledTimes(2);
    props<ComponentProps<typeof CommandPalette>>(CommandPalette).onOpenChange(false);
    expect(props<ComponentProps<typeof CommandPalette>>(CommandPalette).open).toBe(false);
  });

  it('adds no breadcrumb tail outside a conversation route', () => {
    const { props } = mount();
    expect(props<ComponentProps<typeof Header>>(Header).breadcrumbTail).toBeNull();
  });

  it('adds the conversation title to the breadcrumb on its route', () => {
    mocks.pathname = '/dashboard/extensions/agent/chat/conv-1';
    const { props } = mount();
    const tail = props<ComponentProps<typeof Header>>(Header).breadcrumbTail;
    expect(
      (findAll(tail as never, BreadcrumbItem)[0].props as { children: unknown }).children,
    ).toBe('Workspace summary');
  });

  it('adds the performance page name to its breadcrumb', () => {
    mocks.pathname = '/dashboard/extensions/agent/performance';
    const { props } = mount();
    const tail = props<ComponentProps<typeof Header>>(Header).breadcrumbTail;
    expect(
      (findAll(tail as never, BreadcrumbItem)[0].props as { children: unknown }).children,
    ).toBe('Rendimiento');
  });

  it('adds no tail for a conversation that is not in the list', () => {
    mocks.pathname = '/dashboard/extensions/agent/chat/other';
    const { props } = mount();
    expect(props<ComponentProps<typeof Header>>(Header).breadcrumbTail).toBeNull();
  });
});
