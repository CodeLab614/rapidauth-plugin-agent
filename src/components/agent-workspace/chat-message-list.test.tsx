import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { agentMessages } from '../../messages';
import { ChatMessageList } from './chat-message-list';

describe('ChatMessageList', () => {
  it('keeps the scroll container positioned relative to its screen reader labels', () => {
    const html = renderToStaticMarkup(
      <ChatMessageList
        locale="en"
        messages={[]}
        streamingAssistant={null}
        isLoadingConversation={false}
        scrollContainerRef={createRef<HTMLDivElement>()}
      />,
    );

    expect(html).toMatch(/class="(?=[^"]*relative)(?=[^"]*overflow-y-auto)[^"]*"/);
  });

  it('renders empty state when no messages or stream are active', () => {
    const html = renderToStaticMarkup(
      <ChatMessageList
        locale="en"
        messages={[]}
        streamingAssistant={null}
        isLoadingConversation={false}
        scrollContainerRef={createRef<HTMLDivElement>()}
      />,
    );

    expect(html).toContain(agentMessages.en.chat.emptyTitle);
    expect(html).toContain(agentMessages.en.chat.emptyDescription);
  });

  it('renders live streaming assistant thinking indicator and all tool status pills', () => {
    const html = renderToStaticMarkup(
      <ChatMessageList
        locale="es"
        messages={[]}
        streamingAssistant={{
          content: '',
          toolStatuses: [
            {
              toolCallId: 't1',
              toolName: 'profile_get',
              actionName: 'profile.get',
              status: 'running',
            },
            { toolCallId: 't2', toolName: 'users_list', actionName: 'users.list', status: 'done' },
            {
              toolCallId: 't5',
              toolName: 'ui_enable_two_factor',
              actionName: 'ui.enableTwoFactor',
              status: 'done',
            },
            { toolCallId: 't3', toolName: 'get_logs', status: 'error' },
            {
              toolCallId: 't4',
              toolName: 'delete_user',
              status: 'pending_confirmation',
            },
          ],
        }}
        isLoadingConversation={false}
        scrollContainerRef={createRef<HTMLDivElement>()}
      />,
    );
    const { chat } = agentMessages.es;

    expect(html).toContain(chat.thinking);
    expect(html).toContain(
      chat.toolRunning.replace('{tool}', agentMessages.es.actionLabels.profileGet),
    );
    expect(html).toContain(
      chat.toolDone.replace('{tool}', agentMessages.es.actionLabels.usersList),
    );
    expect(html).toContain(
      chat.toolCardOpened.replace('{tool}', agentMessages.es.actionLabels.uiEnableTwoFactor),
    );
    expect(html).toContain(chat.toolError.replace('{tool}', 'get logs'));
    expect(html).toContain(chat.toolPendingConfirmation.replace('{tool}', 'delete user'));
    expect(html).toContain('bg-data-orange/12');
  });

  it('renders streamed partial assistant content when available', () => {
    const html = renderToStaticMarkup(
      <ChatMessageList
        locale="en"
        messages={[]}
        streamingAssistant={{
          content: 'Partial streamed answer',
          toolStatuses: [],
        }}
        isLoadingConversation={false}
        scrollContainerRef={createRef<HTMLDivElement>()}
      />,
    );

    expect(html).toContain('Partial streamed answer');
    expect(html).not.toContain(agentMessages.en.chat.thinking);
  });

  it('shows a saved action that asked for confirmation as pending, never as failed', () => {
    const html = renderToStaticMarkup(
      <ChatMessageList
        locale="es"
        messages={[
          {
            id: 'm1',
            role: 'assistant',
            content: 'Confírmalo en la tarjeta.',
            toolTrace: [
              {
                toolCallId: 't1',
                toolName: 'users_changeRole',
                actionName: 'users.changeRole',
                ok: true,
                pendingConfirmation: true,
              },
            ],
            createdAt: '2026-11-30T00:00:00.000Z',
          },
        ]}
        streamingAssistant={null}
        isLoadingConversation={false}
        scrollContainerRef={createRef<HTMLDivElement>()}
      />,
    );
    const { chat } = agentMessages.es;
    const tool = agentMessages.es.actionLabels.usersChangeRole;

    expect(html).toContain(chat.toolPendingConfirmation.replace('{tool}', tool));
    expect(html).not.toContain(chat.toolError.replace('{tool}', tool));
  });
});
