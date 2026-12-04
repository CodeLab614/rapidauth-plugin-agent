import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { Button } from '@/components/ui/button';
import type { ConversationSummary } from '../../actions/conversations';
import type { AgentWorkspaceState } from '../../chat/read-workspace-state';
import { agentMessages } from '../../messages';
import { findAll, flushPromises, mountComponent } from '../../testing/react-hook-runtime';
import { AgentWorkspaceShell } from './agent-workspace-shell';
import { ChatPanel } from './chat-panel';

const mocks = vi.hoisted(() => ({
  pathname: '/dashboard',
  push: vi.fn(),
  getConversationAction: vi.fn(),
  deleteConversationAction: vi.fn(),
  switchView: vi.fn(),
  isSwitching: false,
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  replaceState: vi.fn(),
}));

vi.mock('react', async () => (await import('../../testing/react-hook-runtime')).reactMock);
vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }));
vi.mock('../../actions/conversations', () => ({
  getConversationAction: mocks.getConversationAction,
  deleteConversationAction: mocks.deleteConversationAction,
}));
vi.mock('../view-transition', () => ({
  useViewSwitch: () => ({ switchView: mocks.switchView, isSwitching: mocks.isSwitching }),
}));
vi.mock('@/components/dashboard/confirm-dialog', () => ({ ConfirmDialog: () => null }));
vi.mock('@/components/dashboard/page-header', () => ({
  PageHeader: () => null,
  PageHeaderActions: () => null,
  PageHeaderDescription: () => null,
  PageHeaderTitle: () => null,
}));
vi.mock('@/components/ui/button', () => ({ Button: () => null }));
vi.mock('./chat-panel', () => ({ ChatPanel: () => null }));

/** Returns a promise that never settles, so a load stays in flight. */
function pending(): Promise<never> {
  return new Promise<never>((_resolve, _reject) => {
    // Intentionally never settles.
  });
}

const conversation: ConversationSummary = {
  id: 'conv-1',
  title: 'Workspace summary',
  provider: 'anthropic',
  model: 'claude-sonnet-4-5',
  updatedAt: '2026-11-29T05:00:00.000Z',
};

const state: AgentWorkspaceState = {
  dashboardView: 'agent',
  gatewayReady: true,
  feedbackEnabled: true,
  gatewayFeatures: { feedback: true, performance: true, promptCache: true },
  keys: [],
  conversations: [conversation],
  hasPassword: true,
};

/** Mounts the shell on the current mocked route. */
function mount(conversations: ConversationSummary[] = [conversation]) {
  const onConversationsChange = vi.fn();
  const hook = mountComponent(AgentWorkspaceShell, {
    locale: 'en' as const,
    user: { name: 'Ada', email: 'ada@example.com', role: 'user', avatar: '/a.png' },
    initialState: state,
    conversations,
    onConversationsChange,
    children: 'Classic page',
  });
  const chat = () => findAll(hook.current, ChatPanel)[0].props as ComponentProps<typeof ChatPanel>;
  const dialog = () =>
    findAll(hook.current, ConfirmDialog)[0].props as ComponentProps<typeof ConfirmDialog>;
  const backButton = () => findAll(hook.current, Button)[0].props as ComponentProps<typeof Button>;
  return { hook, onConversationsChange, chat, dialog, backButton };
}

describe('AgentWorkspaceShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = '/dashboard';
    mocks.isSwitching = false;
    vi.stubGlobal('window', { history: { replaceState: mocks.replaceState } });
  });

  it('renders the route children outside the workspace routes', () => {
    mocks.pathname = '/dashboard/extensions/agent';
    const { hook } = mount();
    expect(hook.current).toMatchObject({ props: { children: 'Classic page' } });
    expect(findAll(hook.current, ChatPanel)).toHaveLength(0);
  });

  it('opens a clean new chat on /dashboard', () => {
    const { chat } = mount();
    expect(chat()).toMatchObject({
      locale: 'en',
      gatewayReady: true,
      conversationId: null,
      conversationTitle: null,
      messages: [],
      user: { name: 'Ada', avatar: '/a.png', hasPassword: true },
      isLoadingConversation: false,
      loadError: null,
      onDeleteConversation: undefined,
    });
    expect(mocks.getConversationAction).not.toHaveBeenCalled();
  });

  it('loads the conversation named by the route and adds it to the sidebar list', async () => {
    mocks.pathname = '/dashboard/extensions/agent/chat/conv-1';
    mocks.getConversationAction.mockResolvedValue({
      response: 'success',
      data: {
        ...conversation,
        messages: [{ id: 'm1' }],
        pendingActions: [{ id: 'p1' }],
      },
    });
    const { chat, onConversationsChange } = mount();

    expect(chat().isLoadingConversation).toBe(true);
    expect(chat().conversationId).toBe('conv-1');
    expect(mocks.getConversationAction).toHaveBeenCalledWith({ conversationId: 'conv-1' });

    await flushPromises();

    expect(chat().isLoadingConversation).toBe(false);
    expect(chat().messages).toEqual([{ id: 'm1' }]);
    expect(chat().initialPendingActions).toEqual([{ id: 'p1' }]);
    expect(chat().conversationTitle).toBe('Workspace summary');
    const updater = onConversationsChange.mock.calls[0][0] as (
      list: ConversationSummary[],
    ) => ConversationSummary[];
    expect(updater([]).map((item) => item.id)).toEqual(['conv-1']);
  });

  it('shows the server message when loading fails and the unexpected error when it throws', async () => {
    mocks.pathname = '/dashboard/extensions/agent/chat/conv-1';
    mocks.getConversationAction.mockResolvedValue({ response: 'error', message: 'Not found' });
    const failed = mount();
    await flushPromises();
    expect(failed.chat().loadError).toBe('Not found');
    expect(failed.chat().isLoadingConversation).toBe(false);

    mocks.getConversationAction.mockRejectedValue(new Error('boom'));
    const thrown = mount();
    await flushPromises();
    expect(thrown.chat().loadError).toBe(agentMessages.en.errors.unexpected);
  });

  it('keeps a chat created on screen and moves only the address to its route', () => {
    const { chat, onConversationsChange } = mount();
    chat().onConversationUpsert(conversation);

    expect(mocks.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/dashboard/extensions/agent/chat/conv-1',
    );
    expect(onConversationsChange).toHaveBeenCalled();
    const updater = onConversationsChange.mock.calls[0][0] as (
      list: ConversationSummary[],
    ) => ConversationSummary[];
    expect(updater([])).toEqual([conversation]);
    expect(mocks.getConversationAction).not.toHaveBeenCalled();
  });

  it('does not rewrite the address when it already is the conversation route', () => {
    mocks.pathname = '/dashboard/extensions/agent/chat/conv-1';
    mocks.getConversationAction.mockReturnValue(pending());
    const { chat } = mount();
    chat().onConversationUpsert(conversation);
    expect(mocks.replaceState).not.toHaveBeenCalled();
  });

  it('ignores the answer of a load that a newer route replaced', async () => {
    mocks.pathname = '/dashboard/extensions/agent/chat/conv-1';
    let resolveFirst: (value: unknown) => void = () => undefined;
    mocks.getConversationAction.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve;
      }),
    );
    mocks.getConversationAction.mockReturnValueOnce(pending());
    const { hook, chat } = mount();

    mocks.pathname = '/dashboard/extensions/agent/chat/conv-2';
    hook.rerender();
    resolveFirst({ response: 'error', message: 'stale' });
    await flushPromises();

    expect(chat().conversationId).toBe('conv-2');
    expect(chat().loadError).toBeNull();
    expect(chat().isLoadingConversation).toBe(true);
  });

  it('ignores a rejected load after a newer route replaces it', async () => {
    mocks.pathname = '/dashboard/extensions/agent/chat/conv-1';
    let rejectFirst: (error: Error) => void = () => undefined;
    mocks.getConversationAction.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectFirst = reject;
      }),
    );
    mocks.getConversationAction.mockReturnValueOnce(pending());
    const { hook, chat } = mount();

    mocks.pathname = '/dashboard/extensions/agent/chat/conv-2';
    hook.rerender();
    rejectFirst(new Error('stale failure'));
    await flushPromises();

    expect(chat().conversationId).toBe('conv-2');
    expect(chat().loadError).toBeNull();
    expect(chat().isLoadingConversation).toBe(true);
  });

  describe('delete', () => {
    /** Mounts on the conversation route and opens the delete dialog. */
    async function openDialog() {
      mocks.pathname = '/dashboard/extensions/agent/chat/conv-1';
      mocks.getConversationAction.mockReturnValue(pending());
      const mounted = mount();
      mounted.chat().onDeleteConversation?.();
      return mounted;
    }

    it('asks for confirmation naming the conversation and closes on cancel', async () => {
      const { dialog } = await openDialog();
      expect(dialog().open).toBe(true);
      expect(dialog().description).toContain('Workspace summary');
      dialog().onOpenChange(true);
      expect(dialog().open).toBe(true);
      dialog().onOpenChange(false);
      expect(dialog().open).toBe(false);
      expect(dialog().description).toBe('');
    });

    it('ignores a confirmation without a pending conversation', async () => {
      const { dialog } = mount();
      await dialog().onConfirm?.();
      expect(mocks.deleteConversationAction).not.toHaveBeenCalled();
    });

    it('deletes, removes it from the list and returns to the new chat', async () => {
      mocks.deleteConversationAction.mockResolvedValue({ response: 'success', message: 'Deleted' });
      const { dialog, onConversationsChange } = await openDialog();

      await dialog().onConfirm?.();

      expect(mocks.deleteConversationAction).toHaveBeenCalledWith({ conversationId: 'conv-1' });
      expect(mocks.toastSuccess).toHaveBeenCalledWith('Deleted');
      const updater = onConversationsChange.mock.calls[0][0] as (
        list: ConversationSummary[],
      ) => ConversationSummary[];
      expect(updater([conversation])).toEqual([]);
      expect(mocks.push).toHaveBeenCalledWith('/dashboard');
    });

    it('shows the server error and the unexpected error', async () => {
      mocks.deleteConversationAction.mockResolvedValue({ response: 'error', message: 'Nope' });
      const failed = await openDialog();
      await failed.dialog().onConfirm?.();
      expect(mocks.toastError).toHaveBeenCalledWith('Nope');
      expect(mocks.push).not.toHaveBeenCalled();

      mocks.deleteConversationAction.mockRejectedValue(new Error('boom'));
      const thrown = await openDialog();
      await thrown.dialog().onConfirm?.();
      expect(mocks.toastError).toHaveBeenCalledWith(agentMessages.en.errors.unexpected);
    });
  });

  describe('back to the classic dashboard', () => {
    it('switches the view and stays quiet on success', async () => {
      mocks.switchView.mockResolvedValue(null);
      const { backButton } = mount();
      await backButton().onClick?.({} as never);
      expect(mocks.switchView).toHaveBeenCalledWith('dashboard');
      expect(mocks.toastError).not.toHaveBeenCalled();
    });

    it('shows the failure message', async () => {
      mocks.switchView.mockResolvedValue('Could not switch');
      const { backButton } = mount();
      await backButton().onClick?.({} as never);
      expect(mocks.toastError).toHaveBeenCalledWith('Could not switch');
    });

    it('does nothing while a switch is running and shows the switching label', async () => {
      mocks.isSwitching = true;
      const { backButton } = mount();
      expect(backButton().disabled).toBe(true);
      await backButton().onClick?.({} as never);
      expect(mocks.switchView).not.toHaveBeenCalled();
    });
  });
});
