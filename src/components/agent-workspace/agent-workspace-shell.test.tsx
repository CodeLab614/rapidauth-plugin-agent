import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentWorkspaceState } from '../../chat/read-workspace-state';
import { agentMessages } from '../../messages';
import { AgentWorkspaceShell } from './agent-workspace-shell';
import type { ChatPanel } from './chat-panel';
import type { ConversationSidebar } from './conversation-sidebar';

const mocks = vi.hoisted(() => ({
  pathname: '/dashboard',
  push: vi.fn(),
  refresh: vi.fn(),
  getConversationAction: vi.fn(),
  switchView: vi.fn(),
  captureChat: vi.fn<(props: ComponentProps<typeof ChatPanel>) => void>(),
  captureSidebar: vi.fn<(props: ComponentProps<typeof ConversationSidebar>) => void>(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock('../../actions/conversations', () => ({
  getConversationAction: mocks.getConversationAction,
}));
vi.mock('../view-transition', () => ({
  useViewSwitch: () => ({ switchView: mocks.switchView, isSwitching: false }),
}));
vi.mock('./chat-panel', () => ({
  ChatPanel: (props: ComponentProps<typeof ChatPanel>) => {
    mocks.captureChat(props);
    return <div data-testid="agent-chat-panel" />;
  },
}));
vi.mock('./conversation-sidebar', () => ({
  ConversationSidebar: (props: ComponentProps<typeof ConversationSidebar>) => {
    mocks.captureSidebar(props);
    return <div data-testid="agent-conversation-sidebar" />;
  },
}));

const sampleState: AgentWorkspaceState = {
  dashboardView: 'agent',
  gatewayReady: true,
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
  conversations: [
    {
      id: 'conv-1',
      title: 'Workspace summary',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      updatedAt: '2026-11-29T05:00:00.000Z',
    },
  ],
};

describe('AgentWorkspaceShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = '/dashboard';
  });

  it.each(['en', 'es'] as const)(
    'renders the page header, conversations panel and ChatPanel on /dashboard in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <AgentWorkspaceShell locale={locale} initialState={sampleState}>
          <section>Classic home</section>
        </AgentWorkspaceShell>,
      );
      const { workspace } = agentMessages[locale];

      expect(html).toContain(workspace.title);
      expect(html).toContain(workspace.description);
      expect(html).toContain(workspace.backToDashboard);
      expect(html).toContain(workspace.providerKeys);
      expect(html).toContain('href="/dashboard/extensions/agent"');
      expect(html).toContain('data-fill=""');
      expect(html).toContain('data-testid="agent-chat-panel"');
      expect(html).not.toContain('Classic home');
      expect(mocks.captureChat).toHaveBeenCalledWith(
        expect.objectContaining({
          locale,
          gatewayReady: true,
          keys: sampleState.keys,
          conversationId: null,
          initialPendingActions: [],
          onOpenConversations: expect.any(Function),
        }),
      );
      expect(mocks.captureSidebar).toHaveBeenCalledWith(
        expect.objectContaining({
          locale,
          conversations: sampleState.conversations,
          activeConversationId: null,
        }),
      );
    },
  );

  it('renders route children instead of ChatPanel on non-root dashboard routes', () => {
    mocks.pathname = '/dashboard/extensions/agent';

    const html = renderToStaticMarkup(
      <AgentWorkspaceShell locale="en" initialState={sampleState}>
        <section>Provider keys settings</section>
      </AgentWorkspaceShell>,
    );

    expect(html).toBe('<section>Provider keys settings</section>');
    expect(mocks.captureChat).not.toHaveBeenCalled();
  });
});
