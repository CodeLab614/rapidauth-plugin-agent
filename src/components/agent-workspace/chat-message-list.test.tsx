import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { agentMessages } from '../../messages';
import { ChatMessageList } from './chat-message-list';

describe('ChatMessageList', () => {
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
            { toolCallId: 't1', toolName: 'get_profile', status: 'running' },
            { toolCallId: 't2', toolName: 'list_users', status: 'done' },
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
    expect(html).toContain(chat.toolRunning.replace('{tool}', 'get_profile'));
    expect(html).toContain(chat.toolDone.replace('{tool}', 'list_users'));
    expect(html).toContain(chat.toolError.replace('{tool}', 'get_logs'));
    expect(html).toContain(chat.toolPendingConfirmation.replace('{tool}', 'delete_user'));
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
});
