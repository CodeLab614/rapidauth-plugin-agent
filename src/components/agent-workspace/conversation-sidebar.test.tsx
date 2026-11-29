import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import type { ConversationSummary } from '../../actions/conversations';
import { agentMessages } from '../../messages';
import { ConversationSidebar } from './conversation-sidebar';

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  captureDialog: vi.fn<(props: ComponentProps<typeof ConfirmDialog>) => void>(),
  deleteConversationAction: vi.fn(),
  setDashboardViewAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/components/dashboard/confirm-dialog', () => ({
  ConfirmDialog: (props: ComponentProps<typeof ConfirmDialog>) => {
    mocks.captureDialog(props);
    return null;
  },
}));
vi.mock('../../actions/conversations', () => ({
  deleteConversationAction: mocks.deleteConversationAction,
  setDashboardViewAction: mocks.setDashboardViewAction,
}));

const sampleConversations: ConversationSummary[] = [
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

describe('ConversationSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['en', 'es'] as const)(
    'renders empty conversations hint, navigation links, and closed ConfirmDialog in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <ConversationSidebar
          locale={locale}
          conversations={[]}
          activeConversationId={null}
          onNewChat={vi.fn()}
          onSelectConversation={vi.fn()}
          onConversationDeleted={vi.fn()}
        />,
      );
      const { workspace } = agentMessages[locale];

      expect(html).toContain(workspace.newChat);
      expect(html).toContain(workspace.conversationsHeading);
      expect(html).toContain(workspace.emptyConversations);
      expect(html).toContain(workspace.providerKeys);
      expect(html).toContain(workspace.backToDashboard);
      expect(html).toContain('/dashboard/extensions/agent');
      expect(mocks.captureDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          open: false,
          tone: 'danger',
          title: workspace.confirmDelete.title,
          confirmLabel: workspace.confirmDelete.confirm,
          cancelLabel: workspace.confirmDelete.cancel,
        }),
      );
    },
  );

  it('renders saved conversations, highlights the active conversation, and labels delete actions', () => {
    const html = renderToStaticMarkup(
      <ConversationSidebar
        locale="en"
        conversations={sampleConversations}
        activeConversationId="conv-1"
        onNewChat={vi.fn()}
        onSelectConversation={vi.fn()}
        onConversationDeleted={vi.fn()}
      />,
    );

    expect(html).toContain('Active users summary');
    expect(html).toContain('Recent sign-in failures');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain(
      agentMessages.en.workspace.deleteConversationAria.replace('{title}', 'Active users summary'),
    );
  });
});
