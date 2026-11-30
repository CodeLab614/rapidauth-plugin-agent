import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { agentMessages } from '../../messages';
import { findAll } from '../../testing/react-hook-runtime';
import { ChatMessageList } from './chat-message-list';

vi.mock('../../actions/message-feedback', () => ({ rateAssistantMessageAction: vi.fn() }));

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

  it('shows feedback controls only for assistant messages with a turn id when enabled', () => {
    const message = {
      id: 'assistant-1',
      role: 'assistant' as const,
      content: 'A helpful response.',
      toolTrace: [],
      createdAt: '2026-11-30T00:00:00.000Z',
      telemetryTurnId: 'a'.repeat(32),
    };
    const feedback = renderToStaticMarkup(
      <ChatMessageList
        locale="en"
        feedbackEnabled
        messages={[message]}
        streamingAssistant={null}
        isLoadingConversation={false}
        scrollContainerRef={createRef<HTMLDivElement>()}
      />,
    );
    const hidden = renderToStaticMarkup(
      <ChatMessageList
        locale="en"
        messages={[message]}
        streamingAssistant={null}
        isLoadingConversation={false}
        scrollContainerRef={createRef<HTMLDivElement>()}
      />,
    );

    expect(feedback).toContain(`aria-label="${agentMessages.en.chat.feedbackPositive}"`);
    expect(feedback).toContain(`aria-label="${agentMessages.en.chat.feedbackNegative}"`);
    expect(feedback).not.toContain('rounded-full border');
    expect(hidden).not.toContain(agentMessages.en.chat.feedbackPositive);
  });

  it('shows the loading state and hides saved messages and footer content', () => {
    const html = renderToStaticMarkup(
      <ChatMessageList
        locale="en"
        messages={[
          {
            id: 'loading-user',
            role: 'user',
            content: 'Hidden while loading',
            toolTrace: [],
            createdAt: '2026-11-30T00:00:00.000Z',
          },
        ]}
        streamingAssistant={null}
        isLoadingConversation
        scrollContainerRef={createRef<HTMLDivElement>()}
      >
        <span>Loading footer</span>
      </ChatMessageList>,
    );

    expect(html).toContain(agentMessages.en.chat.loadingConversation);
    expect(html).not.toContain('Hidden while loading');
    expect(html).not.toContain('Loading footer');
  });

  it('forwards a selected starter suggestion', () => {
    const onSuggestionSelect = vi.fn();
    const tree = ChatMessageList({
      locale: 'en',
      messages: [],
      streamingAssistant: null,
      isLoadingConversation: false,
      scrollContainerRef: createRef<HTMLDivElement>(),
      onSuggestionSelect,
    });
    const firstSuggestion = findAll(tree, Button)[0];
    const suggestion = agentMessages.en.chat.suggestions.users;

    (firstSuggestion.props as { onClick: () => void }).onClick();

    expect(onSuggestionSelect).toHaveBeenCalledWith(suggestion);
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
            role: 'user',
            content: 'Cambia mi rol.',
            toolTrace: [],
            createdAt: '2026-11-30T00:00:00.000Z',
          },
          {
            id: 'm2',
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
              {
                toolCallId: 't2',
                toolName: 'users_list',
                actionName: 'users.list',
                ok: true,
              },
              {
                toolCallId: 't3',
                toolName: 'users_delete',
                actionName: 'users.delete',
                ok: false,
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

    expect(html).toContain('Cambia mi rol.');
    expect(html).toContain(chat.toolPendingConfirmation.replace('{tool}', tool));
    expect(html).toContain(
      chat.toolError.replace('{tool}', agentMessages.es.actionLabels.usersDelete),
    );
    expect(html).not.toContain(chat.toolError.replace('{tool}', tool));
  });

  it('does not render a markdown block for an empty saved assistant message', () => {
    const html = renderToStaticMarkup(
      <ChatMessageList
        locale="en"
        messages={[
          {
            id: 'empty-assistant',
            role: 'assistant',
            content: '',
            toolTrace: [],
            createdAt: '2026-11-30T00:00:00.000Z',
          },
        ]}
        streamingAssistant={null}
        isLoadingConversation={false}
        scrollContainerRef={createRef<HTMLDivElement>()}
      />,
    );

    expect(html).toContain(agentMessages.en.chat.assistantLabel);
    expect(html).not.toContain('empty-assistant');
  });
});
