import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppSidebar,
  AppSidebarFooter,
  AppSidebarHeader,
  AppSidebarItem,
  AppSidebarNav,
  AppSidebarThemeSelector,
} from '@/components/dashboard/app-sidebar';
import { Sidebar } from '@/components/ui/sidebar';
import type { ConversationSummary } from '../../actions/conversations';
import { agentMessages } from '../../messages';
import { findAll, mountComponent } from '../../testing/react-hook-runtime';
import { ConversationSidebar } from './conversation-sidebar';

const mocks = vi.hoisted(() => ({
  pathname: '/dashboard',
  isMobile: false,
  setOpenMobile: vi.fn(),
}));

vi.mock('react', async () => (await import('../../testing/react-hook-runtime')).reactMock);
vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname }));
vi.mock('@/components/ui/sidebar', () => ({
  Sidebar: () => null,
  useSidebar: () => ({
    isMobile: mocks.isMobile,
    setOpenMobile: mocks.setOpenMobile,
  }),
}));
vi.mock('@/components/ui/badge', () => ({ Badge: 'span' }));
vi.mock('@/components/dashboard/app-sidebar', () => ({
  AppSidebar: () => null,
  AppSidebarFooter: () => null,
  AppSidebarHeader: () => null,
  AppSidebarItem: () => null,
  AppSidebarNav: () => null,
  AppSidebarThemeSelector: () => null,
}));

const conversations: ConversationSummary[] = [
  {
    id: 'conv-1',
    title: 'Active users summary',
    provider: 'anthropic',
    model: 'claude-sonnet-4-5',
    updatedAt: '2026-11-29T06:00:00.000Z',
  },
  {
    id: 'conv-2',
    title: 'Recent sign-in failures',
    provider: 'openai',
    model: 'gpt-4.1',
    updatedAt: '2026-11-29T05:00:00.000Z',
  },
];

/** Reads the props of every AppSidebarItem in the rendered tree. */
function itemProps(tree: unknown) {
  return findAll(tree as never, AppSidebarItem).map(
    (element) => element.props as ComponentProps<typeof AppSidebarItem>,
  );
}

describe('ConversationSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = '/dashboard';
    mocks.isMobile = false;
  });

  it.each(['en', 'es'] as const)(
    'renders new chat, one linked item per conversation and the footer in %s',
    (locale) => {
      const { workspace } = agentMessages[locale];
      const { current } = mountComponent(ConversationSidebar, {
        locale,
        conversations,
      });
      const items = itemProps(current);

      expect(items.map((item) => item.href)).toEqual([
        '/dashboard',
        '/dashboard/extensions/agent/chat/conv-1',
        '/dashboard/extensions/agent/chat/conv-2',
        '/dashboard/extensions/agent',
      ]);
      expect(items[0].children).toBe(workspace.newChat);
      expect(items[1].children).toBe('Active users summary');
      expect(items[3].children).toBe(workspace.providerKeys);
      expect(items.every((item) => item.exact)).toBe(true);
      expect(findAll(current, AppSidebarHeader)).toHaveLength(1);
      expect(findAll(current, AppSidebarFooter)).toHaveLength(1);
      expect(findAll(current, AppSidebarThemeSelector)).toHaveLength(1);
      expect(findAll(current, AppSidebarNav)[0].props).toMatchObject({
        'aria-label': workspace.conversationsHeading,
      });
    },
  );

  it('renders only the fixed items without conversations', () => {
    const { current } = mountComponent(ConversationSidebar, {
      locale: 'en' as const,
      conversations: [],
    });
    expect(itemProps(current)).toHaveLength(2);
  });

  it('shows the performance link with its admin badge only for admins', () => {
    const { current } = mountComponent(ConversationSidebar, {
      locale: 'es' as const,
      conversations: [],
      hasAdminAccess: true,
    });
    const items = itemProps(current);
    expect(items.map((item) => item.href)).toEqual([
      '/dashboard',
      '/dashboard/extensions/agent/performance',
      '/dashboard/extensions/agent',
    ]);
    expect(items[1].children).toEqual(
      expect.arrayContaining([
        agentMessages.es.performance.navigation,
        expect.objectContaining({ type: 'span' }),
      ]),
    );
    const { current: regular } = mountComponent(ConversationSidebar, {
      locale: 'es' as const,
      conversations: [],
      hasAdminAccess: false,
    });
    expect(itemProps(regular).map((item) => item.href)).not.toContain(
      '/dashboard/extensions/agent/performance',
    );
  });

  it('wraps the panel in a desktop container on wide screens', () => {
    const { current } = mountComponent(ConversationSidebar, {
      locale: 'en' as const,
      conversations,
    });
    expect(findAll(current, Sidebar)).toHaveLength(0);
    expect(findAll(current, AppSidebar)[0].props).toMatchObject({
      className: undefined,
    });
  });

  it('renders the panel inside the mobile sheet on narrow screens', () => {
    mocks.isMobile = true;
    const { current } = mountComponent(ConversationSidebar, {
      locale: 'en' as const,
      conversations,
    });
    expect(findAll(current, Sidebar)).toHaveLength(1);
    expect(findAll(current, AppSidebar)[0].props).toMatchObject({
      className: 'h-full w-full rounded-none',
    });
  });

  it('closes the mobile sheet only after the pathname changes', () => {
    const mounted = mountComponent(ConversationSidebar, {
      locale: 'en' as const,
      conversations,
    });
    expect(mocks.setOpenMobile).not.toHaveBeenCalled();

    mounted.rerender();
    expect(mocks.setOpenMobile).not.toHaveBeenCalled();

    mocks.pathname = '/dashboard/extensions/agent/chat/conv-1';
    mounted.rerender();
    expect(mocks.setOpenMobile).toHaveBeenCalledWith(false);
  });
});
