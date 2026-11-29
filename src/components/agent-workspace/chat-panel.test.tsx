import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationMessageItem } from '../../actions/conversations';
import type { PendingActionSummary } from '../../actions/pending-actions';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';
import { ChatPanel } from './chat-panel';
import type { UseVoiceDictationResult } from './hooks/use-voice-dictation';

const voiceMock = vi.hoisted((): { state: UseVoiceDictationResult } => ({
  state: {
    isSupported: false,
    isListening: false,
    interimTranscript: '',
    error: null,
    start: vi.fn(),
    stop: vi.fn(),
    toggle: vi.fn(),
    clearError: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('../../actions/pending-actions', () => ({
  resolvePendingActionAction: vi.fn(),
}));

vi.mock('../../actions/provider-keys', () => ({
  listSavedProviderModelsAction: vi.fn(),
}));

vi.mock('./hooks/use-voice-dictation', () => ({
  useVoiceDictation: () => voiceMock.state,
}));

const sampleKeys: ProviderKeySummary[] = [
  {
    id: 'key-1',
    provider: 'anthropic',
    last4: '4321',
    defaultModel: 'claude-sonnet-4-5',
    defaultModelName: 'Claude Sonnet 4.5',
    keyMismatch: false,
    updatedAt: '2026-11-29T04:00:00.000Z',
  },
  {
    id: 'key-2',
    provider: 'openai',
    last4: '9876',
    defaultModel: 'gpt-4.1',
    defaultModelName: 'GPT-4.1',
    keyMismatch: false,
    updatedAt: '2026-11-29T03:00:00.000Z',
  },
];

const sampleMessages: ConversationMessageItem[] = [
  {
    id: 'msg-1',
    role: 'user',
    content: 'How many users signed up today?',
    toolTrace: [],
    createdAt: '2026-11-29T05:00:00.000Z',
  },
  {
    id: 'msg-2',
    role: 'assistant',
    content: 'There are 12 active users in total.',
    toolTrace: [
      { toolCallId: 'call-1', toolName: 'get_users_summary', ok: true },
      { toolCallId: 'call-2', toolName: 'get_system_logs', ok: false },
    ],
    createdAt: '2026-11-29T05:00:05.000Z',
  },
];

describe('ChatPanel', () => {
  beforeEach(() => {
    voiceMock.state = {
      isSupported: false,
      isListening: false,
      interimTranscript: '',
      error: null,
      start: vi.fn(),
      stop: vi.fn(),
      toggle: vi.fn(),
      clearError: vi.fn(),
    };
  });

  it.each(['en', 'es'] as const)(
    'renders the empty chat state, provider selector, voice button, and composer in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <ChatPanel
          locale={locale}
          gatewayReady
          keys={sampleKeys}
          conversationId={null}
          messages={[]}
          onConversationUpsert={vi.fn()}
          onMessagesChange={vi.fn()}
        />,
      );
      const copy = agentMessages[locale];

      expect(html).toContain(copy.workspace.newChat);
      expect(html).toContain(copy.chat.emptyTitle);
      expect(html).toContain(copy.chat.emptyDescription);
      expect(html).toContain(copy.chat.inputPlaceholder);
      expect(html).toContain(copy.chat.sendButton);
      expect(html).toContain(copy.chat.providerLabel);
      expect(html).toContain(copy.chat.voice.unsupported);
    },
  );

  it('renders conversation history with user and assistant messages plus read-only tool pills', () => {
    const html = renderToStaticMarkup(
      <ChatPanel
        locale="en"
        gatewayReady
        keys={sampleKeys}
        conversationId="conv-1"
        conversationTitle="Daily signup check"
        conversationProvider="openai"
        messages={sampleMessages}
        onConversationUpsert={vi.fn()}
        onMessagesChange={vi.fn()}
      />,
    );
    const { chat } = agentMessages.en;

    expect(html).toContain('Daily signup check');
    expect(html).toContain('How many users signed up today?');
    expect(html).toContain('There are 12 active users in total.');
    expect(html).toContain(chat.userLabel);
    expect(html).toContain(chat.assistantLabel);
    expect(html).toContain(chat.toolDone.replace('{tool}', 'get_users_summary'));
    expect(html).toContain(chat.toolError.replace('{tool}', 'get_system_logs'));
  });

  it('shows notices and link to /dashboard/extensions/agent when gateway is down or no keys are connected', () => {
    const html = renderToStaticMarkup(
      <ChatPanel
        locale="es"
        gatewayReady={false}
        keys={[]}
        conversationId={null}
        messages={[]}
        loadError={agentMessages.es.errors.conversationNotFound}
        onConversationUpsert={vi.fn()}
        onMessagesChange={vi.fn()}
      />,
    );
    const copy = agentMessages.es;

    expect(html).toContain(copy.workspace.gatewayUnavailableTitle);
    expect(html).toContain(copy.workspace.noKeysTitle);
    expect(html).toContain(copy.workspace.noKeysAction);
    expect(html).toContain('/dashboard/extensions/agent');
    expect(html).toContain(copy.errors.conversationNotFound);
    expect(html).toContain('disabled=""');
  });

  it('shows a loading indicator while a saved conversation is being fetched', () => {
    const html = renderToStaticMarkup(
      <ChatPanel
        locale="en"
        gatewayReady
        keys={sampleKeys}
        conversationId="conv-1"
        messages={[]}
        isLoadingConversation
        onConversationUpsert={vi.fn()}
        onMessagesChange={vi.fn()}
      />,
    );

    expect(html).toContain(agentMessages.en.chat.loadingConversation);
  });

  it('renders pending confirmation cards loaded with the conversation', () => {
    const pendingActions: PendingActionSummary[] = [
      {
        id: 'pending-1',
        toolCallId: 'call-9',
        actionName: 'users.resetPassword',
        input: { userId: 'user-7' },
        status: 'pending',
        expiresAt: '2026-11-29T18:45:00.000Z',
      },
    ];
    const html = renderToStaticMarkup(
      <ChatPanel
        locale="es"
        gatewayReady
        keys={sampleKeys}
        conversationId="conv-1"
        messages={sampleMessages}
        initialPendingActions={pendingActions}
        onConversationUpsert={vi.fn()}
        onMessagesChange={vi.fn()}
      />,
    );
    const { chat } = agentMessages.es;

    expect(html).toContain(chat.confirmationTitle);
    expect(html).toContain('users.resetPassword');
    expect(html).toContain('user-7');
    expect(html).toContain(chat.confirmButton);
    expect(html).toContain(chat.cancelActionButton);
  });

  it.each(['en', 'es'] as const)(
    'renders the live listening bar with interim transcript and stop voice button in %s',
    (locale) => {
      voiceMock.state = {
        ...voiceMock.state,
        isSupported: true,
        isListening: true,
        interimTranscript: 'Check active sessions',
      };

      const html = renderToStaticMarkup(
        <ChatPanel
          locale={locale}
          gatewayReady
          keys={sampleKeys}
          conversationId="conv-1"
          messages={[]}
          onConversationUpsert={vi.fn()}
          onMessagesChange={vi.fn()}
        />,
      );
      const { voice } = agentMessages[locale].chat;

      expect(html).toContain('aria-live="polite"');
      expect(html).toContain(voice.listening);
      expect(html).toContain('Check active sessions');
      expect(html).toContain(`aria-label="${voice.stopButton}"`);
      expect(html).toContain('aria-pressed="true"');
    },
  );

  it.each(['en', 'es'] as const)(
    'renders a localized error notice when voice dictation reports an error in %s',
    (locale) => {
      voiceMock.state = {
        ...voiceMock.state,
        isSupported: true,
        isListening: false,
        error: 'permissionDenied',
      };

      const html = renderToStaticMarkup(
        <ChatPanel
          locale={locale}
          gatewayReady
          keys={sampleKeys}
          conversationId="conv-1"
          messages={[]}
          onConversationUpsert={vi.fn()}
          onMessagesChange={vi.fn()}
        />,
      );
      const { voice } = agentMessages[locale].chat;

      expect(html).toContain(voice.errors.permissionDenied);
      expect(html).toContain(`aria-label="${voice.startButton}"`);
    },
  );
});
