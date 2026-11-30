import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationMessageItem } from '../../actions/conversations';
import type { PendingActionSummary } from '../../actions/pending-actions';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';
import { ChatPanel } from './chat-panel';
import type { ModelPicker } from './model-picker';
import type { VoiceDictationButton } from './voice-dictation-button';

const pickerMock = vi.hoisted(() => ({
  capturePicker: vi.fn<(props: ComponentProps<typeof ModelPicker>) => void>(),
}));

const voiceMock = vi.hoisted(() => ({
  captureVoice: vi.fn<(props: ComponentProps<typeof VoiceDictationButton>) => void>(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/components/dashboard', () => ({
  AccountDeletionForm: () => null,
  AvatarRow: () => null,
  BackupCodesStep: () => null,
  ChangePasswordForm: () => null,
  Disable2FAForm: () => null,
  PasswordStepForm: () => null,
  QRCodeStep: () => null,
  VerifyCodeForm: () => null,
}));

vi.mock('../../actions/pending-actions', () => ({
  resolvePendingActionAction: vi.fn(),
}));

vi.mock('../../actions/provider-keys', () => ({
  listSavedProviderModelsAction: vi.fn(),
}));

vi.mock('./model-picker', async (importOriginal) => {
  const actual = await importOriginal<{ ModelPicker: typeof ModelPicker }>();
  return {
    ModelPicker: (props: ComponentProps<typeof ModelPicker>) => {
      pickerMock.capturePicker(props);
      return actual.ModelPicker(props);
    },
  };
});

vi.mock('./voice-dictation-button', () => ({
  VoiceDictationButton: (props: ComponentProps<typeof VoiceDictationButton>) => {
    voiceMock.captureVoice(props);
    return <div data-testid="voice-dictation-button" />;
  },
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
      { toolCallId: 'call-1', toolName: 'users_summary', actionName: 'users.summary', ok: true },
      { toolCallId: 'call-2', toolName: 'get_system_logs', ok: false },
    ],
    createdAt: '2026-11-29T05:00:05.000Z',
  },
];

const sampleUser = { name: 'Ada', avatar: undefined, hasPassword: true };

describe('ChatPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['en', 'es'] as const)(
    'renders the empty chat state, provider selector, voice button, and composer in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <ChatPanel
          user={sampleUser}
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
      expect(html).toContain(copy.chat.composerHint);
      expect(html).toContain(`aria-label="${copy.chat.modelPicker.triggerLabel}"`);
      expect(html).toContain(copy.workspace.chatDescription);
      expect(html).toContain('data-testid="voice-dictation-button"');
      expect(voiceMock.captureVoice).toHaveBeenCalledWith(
        expect.objectContaining({
          locale,
          disabled: false,
          provider: 'anthropic',
          connectedProviders: ['anthropic', 'openai'],
          onTranscript: expect.any(Function),
        }),
      );
    },
  );

  it('wires the model picker with the connected keys, the saved models and the active selection', () => {
    renderToStaticMarkup(
      <ChatPanel
        user={sampleUser}
        locale="en"
        gatewayReady
        keys={sampleKeys}
        conversationId="conv-1"
        conversationProvider="openai"
        conversationModel="gpt-4.1"
        messages={[]}
        onConversationUpsert={vi.fn()}
        onMessagesChange={vi.fn()}
      />,
    );

    expect(pickerMock.capturePicker).toHaveBeenCalledWith(
      expect.objectContaining({
        locale: 'en',
        keys: sampleKeys,
        provider: 'openai',
        model: 'gpt-4.1',
        disabled: false,
        modelsByProvider: {
          anthropic: [{ id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5' }],
          openai: [{ id: 'gpt-4.1', name: 'GPT-4.1' }],
        },
        onModelChange: expect.any(Function),
        onReasoningChange: expect.any(Function),
      }),
    );
  });

  it('renders conversation history with user and assistant messages plus read-only tool pills', () => {
    const html = renderToStaticMarkup(
      <ChatPanel
        user={sampleUser}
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
    expect(html).not.toContain('lucide-trash');
    expect(html).toContain(chat.assistantLabel);
    expect(html).toContain(
      chat.toolDone.replace('{tool}', agentMessages.en.actionLabels.usersSummary),
    );
    expect(html).toContain(chat.toolError.replace('{tool}', 'get system logs'));
  });

  it('shows notices and link to /dashboard/extensions/agent when gateway is down or no keys are connected', () => {
    const html = renderToStaticMarkup(
      <ChatPanel
        user={sampleUser}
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
        user={sampleUser}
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
        user={sampleUser}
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
    expect(html).toContain(agentMessages.es.actionLabels.usersResetPassword);
    expect(html).toContain('user-7');
    expect(html).toContain(chat.confirmButton);
    expect(html).toContain(chat.cancelActionButton);
  });

  it('shows the delete button only when the workspace provides onDeleteConversation', () => {
    const render = (onDeleteConversation?: () => void) =>
      renderToStaticMarkup(
        <ChatPanel
          user={sampleUser}
          locale="es"
          gatewayReady
          keys={sampleKeys}
          conversationId="conv-1"
          conversationTitle="Resumen"
          messages={[]}
          onDeleteConversation={onDeleteConversation}
          onConversationUpsert={vi.fn()}
          onMessagesChange={vi.fn()}
        />,
      );

    const withDelete = render(vi.fn());
    expect(withDelete).toContain(
      `aria-label="${agentMessages.es.workspace.deleteConversationAria.replace('{title}', 'Resumen')}"`,
    );
    expect(withDelete).toContain('lucide-trash');
    expect(render()).not.toContain('lucide-trash');
  });

  describe('secure cards', () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
      vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.doUnmock('react');
      vi.resetModules();
    });

    it('renders a secure card for each secure-card event and ignores a repeated tool call', async () => {
      const frames: [string, unknown][] = [
        ['conversation', { conversationId: 'c1', title: 'T', provider: 'anthropic', model: 'm' }],
        ['secure-card', { toolCallId: 'tc-1', card: 'enableTwoFactor' }],
        ['secure-card', { toolCallId: 'tc-1', card: 'enableTwoFactor' }],
        ['secure-card', { toolCallId: 'tc-2', card: 'uploadAvatar' }],
        ['done', { conversationId: 'c1', messageId: 'm1' }],
      ];
      fetchMock.mockResolvedValue(
        new Response(
          frames
            .map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
            .join(''),
        ),
      );
      // The fake React runtime lets the panel keep state outside a browser.
      vi.resetModules();
      const { findAll, mountComponent, reactMock } =
        await import('../../testing/react-hook-runtime');
      vi.doMock('react', () => reactMock);
      vi.doMock('../../actions/provider-keys', () => ({
        listSavedProviderModelsAction: vi.fn().mockResolvedValue({ response: 'error' }),
      }));
      const { ChatPanel: StatefulChatPanel } = await import('./chat-panel');
      const { SecureCard } = await import('./secure-card');
      const { Textarea } = await import('@/components/ui/textarea');
      const user = { name: 'Ada', avatar: '/ada.png', hasPassword: true };
      const hook = mountComponent(StatefulChatPanel, {
        locale: 'en' as const,
        gatewayReady: true,
        keys: sampleKeys,
        conversationId: null,
        messages: [],
        user,
        onConversationUpsert: vi.fn(),
        onMessagesChange: vi.fn(),
      });
      expect(findAll(hook.current, SecureCard)).toHaveLength(0);

      const textarea = findAll(hook.current, Textarea)[0].props as ComponentProps<typeof Textarea>;
      textarea.onChange?.({ target: { value: 'turn on 2fa' } } as never);
      const form = findAll(hook.current, 'form')[0].props as { onSubmit: (event: unknown) => void };
      form.onSubmit({ preventDefault: vi.fn() });
      await vi.waitFor(() => {
        expect(findAll(hook.current, SecureCard)).toHaveLength(2);
      });

      expect(findAll(hook.current, SecureCard).map((card) => card.props)).toEqual([
        expect.objectContaining({ locale: 'en', card: 'enableTwoFactor', user }),
        expect.objectContaining({ locale: 'en', card: 'uploadAvatar', user }),
      ]);
    });

    it('shows the cards opened by a reply only after its answer is written', async () => {
      const encoder = new TextEncoder();
      let push: (event: string, data: unknown) => void = () => {};
      let close: () => void = () => {};
      fetchMock.mockResolvedValue(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              push = (event, data) =>
                controller.enqueue(
                  encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
                );
              close = () => controller.close();
            },
          }),
        ),
      );
      vi.resetModules();
      const { findAll, mountComponent, reactMock } =
        await import('../../testing/react-hook-runtime');
      vi.doMock('react', () => reactMock);
      vi.doMock('../../actions/provider-keys', () => ({
        listSavedProviderModelsAction: vi.fn().mockResolvedValue({ response: 'error' }),
      }));
      const { ChatPanel: StatefulChatPanel } = await import('./chat-panel');
      const { ChatMessageList } = await import('./chat-message-list');
      const { SecureCard } = await import('./secure-card');
      const { Textarea } = await import('@/components/ui/textarea');
      const hook = mountComponent(StatefulChatPanel, {
        locale: 'en' as const,
        gatewayReady: true,
        keys: sampleKeys,
        conversationId: null,
        messages: [],
        user: { name: 'Ada', hasPassword: true },
        onConversationUpsert: vi.fn(),
        onMessagesChange: vi.fn(),
      });
      const textarea = findAll(hook.current, Textarea)[0].props as ComponentProps<typeof Textarea>;
      textarea.onChange?.({ target: { value: 'change my password' } } as never);
      const form = findAll(hook.current, 'form')[0].props as { onSubmit: (event: unknown) => void };
      form.onSubmit({ preventDefault: vi.fn() });

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      push('tool-status', {
        toolCallId: 'tc-1',
        toolName: 'ui_change_password',
        actionName: 'ui.changePassword',
        status: 'done',
      });
      push('secure-card', { toolCallId: 'tc-1', card: 'changePassword' });
      push('text-delta', { delta: 'Complete the card below.' });
      await vi.waitFor(() => {
        const list = findAll(hook.current, ChatMessageList)[0].props as {
          streamingAssistant: { content: string } | null;
        };
        expect(list.streamingAssistant?.content).toBe('Complete the card below.');
      });
      expect(findAll(hook.current, SecureCard)).toHaveLength(0);

      push('done', { conversationId: 'c1', messageId: 'm1' });
      close();
      await vi.waitFor(() => {
        expect(findAll(hook.current, SecureCard)).toHaveLength(1);
      });
    });
  });

  describe('live dictation submission', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.doUnmock('react');
      vi.resetModules();
    });

    async function mountDictatingPanel() {
      vi.resetModules();
      const { findAll, mountComponent, reactMock } =
        await import('../../testing/react-hook-runtime');
      vi.doMock('react', () => reactMock);
      vi.doMock('../../actions/provider-keys', () => ({
        listSavedProviderModelsAction: vi.fn().mockResolvedValue({ response: 'error' }),
      }));
      const { ChatPanel: StatefulChatPanel } = await import('./chat-panel');
      const { VoiceDictationButton } = await import('./voice-dictation-button');
      const { Button } = await import('@/components/ui/button');
      const { Textarea } = await import('@/components/ui/textarea');
      const hook = mountComponent(StatefulChatPanel, {
        locale: 'en' as const,
        gatewayReady: true,
        keys: sampleKeys,
        conversationId: null,
        messages: [],
        user: sampleUser,
        onConversationUpsert: vi.fn(),
        onMessagesChange: vi.fn(),
      });
      const textarea = findAll(hook.current, Textarea)[0].props as ComponentProps<typeof Textarea>;
      textarea.onChange?.({ target: { value: 'saved draft' } } as never);
      const voiceProps = findAll(hook.current, VoiceDictationButton)[0].props as ComponentProps<
        typeof VoiceDictationButton
      >;
      voiceProps?.onRecordingChange?.(true);
      hook.rerender();
      return { hook, findAll, Button, Textarea };
    }

    it('disables the send button while live dictation is active', async () => {
      const { hook, findAll, Button } = await mountDictatingPanel();
      const sendButton = findAll(hook.current, Button).find(
        (button) => (button.props as ComponentProps<typeof Button>).type === 'submit',
      );

      expect((sendButton?.props as ComponentProps<typeof Button> | undefined)?.disabled).toBe(true);
    });

    it('does not send the saved draft when Enter is pressed during dictation', async () => {
      const fetchMock = vi.fn<typeof fetch>();
      vi.stubGlobal('fetch', fetchMock);
      const { hook, findAll, Textarea } = await mountDictatingPanel();
      const textarea = findAll(hook.current, Textarea)[0].props as ComponentProps<typeof Textarea>;
      const preventDefault = vi.fn();

      textarea.onKeyDown?.({ key: 'Enter', shiftKey: false, preventDefault } as never);
      await Promise.resolve();

      expect(preventDefault).toHaveBeenCalledOnce();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
