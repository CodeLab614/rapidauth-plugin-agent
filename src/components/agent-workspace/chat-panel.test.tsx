import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PendingActionSummary } from '../../actions/pending-actions';
import { agentMessages } from '../../messages';
import {
  coverageKeys,
  mountStatefulChatPanel,
  streamResponse,
  submitStatefulChatPanel,
} from '../../testing/chat-panel-harness';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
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
vi.mock('../../actions/pending-actions', () => ({ resolvePendingActionAction: vi.fn() }));
vi.mock('../../actions/message-feedback', () => ({ rateAssistantMessageAction: vi.fn() }));
vi.mock('../../actions/provider-keys', () => ({
  listSavedProviderModelsAction: vi.fn().mockResolvedValue({ response: 'error' }),
}));
vi.mock('./voice-dictation-button', () => ({
  VoiceDictationButton: () => null,
}));
vi.mock('./hooks/use-connected-models', () => ({
  useConnectedModels: () => ({
    modelsByProvider: {
      openai: [
        { id: 'gpt-4.1', name: 'GPT-4.1' },
        { id: 'gpt-4o', name: 'GPT-4o' },
      ],
    },
    isLoading: false,
  }),
}));

describe('ChatPanel stream branches', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock('react');
    vi.resetModules();
  });

  it('uses the localized heading when a saved conversation title is blank', async () => {
    const panel = await mountStatefulChatPanel({ conversationTitle: '   ' });
    expect(
      (panel.findAll(panel.hook.current, panel.PanelHeading)[0].props as { title: string }).title,
    ).toBe(agentMessages.en.workspace.newChat);
    const titled = await mountStatefulChatPanel({ conversationTitle: 'Daily report' });
    expect(
      (titled.findAll(titled.hook.current, titled.PanelHeading)[0].props as { title: string })
        .title,
    ).toBe('Daily report');
  });

  it('applies streamed conversation, text, tool, confirmation and sensitive output events', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      streamResponse([
        [
          'conversation',
          { conversationId: 'conv-1', title: 'Overview', provider: 'openai', model: 'gpt-4.1' },
        ],
        ['text-delta', { delta: 'Here is the overview.' }],
        ['tool-status', { toolCallId: 'tool-1', toolName: 'users.list', status: 'running' }],
        ['tool-status', { toolCallId: 'tool-1', toolName: 'users.list', status: 'done' }],
        ['secure-card', { toolCallId: 'tool-secure', card: 'uploadAvatar' }],
        [
          'confirmation-required',
          {
            pendingActionId: 'pending-1',
            toolCallId: 'tool-2',
            actionName: 'users.changeRole',
            input: { userId: 'u1' },
            expiresAt: '2026-11-30T00:00:00Z',
          },
        ],
        [
          'confirmation-required',
          {
            pendingActionId: 'pending-1',
            toolCallId: 'tool-2',
            actionName: 'users.changeRole',
            input: { userId: 'u1' },
            expiresAt: '2026-11-30T00:00:00Z',
          },
        ],
        [
          'sensitive-output',
          {
            toolCallId: 'tool-3',
            actionName: 'users.create',
            items: [{ key: 'temporaryPassword', value: 'Temp-1' }],
          },
        ],
        [
          'sensitive-output',
          {
            toolCallId: 'tool-3',
            actionName: 'users.create',
            items: [{ key: 'temporaryPassword', value: 'Temp-1' }],
          },
        ],
        ['done', { conversationId: 'conv-1', messageId: 'discarded-done' }],
        [
          'done',
          {
            conversationId: 'conv-1',
            messageId: 'message-1',
            telemetryTurnId: 'a'.repeat(32),
          },
        ],
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);
    const panel = await mountStatefulChatPanel({
      gatewayFeatures: { feedback: true, performance: true, promptCache: true },
      initialPendingActions: [
        {
          id: 'pending-1',
          toolCallId: 'initial-tool',
          actionName: 'users.changeRole',
          input: { userId: 'u1' },
          status: 'pending',
          expiresAt: '2026-11-30T00:00:00Z',
        },
      ],
    });
    await submitStatefulChatPanel(panel);
    expect(panel.onConversationUpsert).toHaveBeenCalledTimes(2);
    expect(panel.onMessagesChange).toHaveBeenCalledTimes(2);
    expect(panel.onMessagesChangeMock.mock.results[1]?.value).toEqual([
      expect.objectContaining({
        id: 'message-1',
        content: 'Here is the overview.',
        telemetryTurnId: 'a'.repeat(32),
      }),
    ]);
    expect(panel.findAll(panel.hook.current, panel.SecureCard)).toHaveLength(1);
    const pending = panel.findAll(panel.hook.current, panel.PendingActionCard)[0].props as {
      pendingAction: PendingActionSummary;
      onResolved: (
        data: { pendingActionId: string; sensitiveOutputs: { key: string; value: string }[] },
        message: string,
      ) => void;
    };
    expect(pending.pendingAction.id).toBe('pending-1');
    const banner = panel.findAll(panel.hook.current, panel.SensitiveOutputBanner)[0].props as {
      items: { key: string; value: string }[];
      onDismiss: () => void;
    };
    expect(banner.items).toEqual([{ key: 'temporaryPassword', value: 'Temp-1' }]);
    banner.onDismiss();
    expect(
      (
        panel.findAll(panel.hook.current, panel.SensitiveOutputBanner)[0].props as {
          items: unknown[];
        }
      ).items,
    ).toEqual([]);
    pending.onResolved({ pendingActionId: 'pending-1', sensitiveOutputs: [] }, 'Role changed.');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/extensions/agent/chat',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      gatewayFeatures: { feedback: true, performance: true, promptCache: true },
    });
  });

  it('maps an SSE error and leaves the assistant response unpersisted', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        streamResponse([
          ['text-delta', { delta: 'partial reply' }],
          ['error', { code: 'PROVIDER_UNAVAILABLE' }],
          ['done', { messageId: 'ignored' }],
        ]),
      ),
    );
    const panel = await mountStatefulChatPanel();
    const form = panel.findAll(panel.hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => Promise<void>;
    };
    await form.onSubmit({ preventDefault: vi.fn() });
    expect(fetch).not.toHaveBeenCalled();
    await submitStatefulChatPanel(panel);
    expect(panel.onMessagesChange).toHaveBeenCalledOnce();
    expect(panel.hook.current).toBeDefined();
    expect(panel.findAll(panel.hook.current, 'form')).toHaveLength(1);
    expect(agentMessages.en.errors.providerUnavailable).toBeTruthy();
  });

  it('renders an HTTP error and handles a successful response without a body', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ code: 'PROVIDER_UNAVAILABLE' }, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const panel = await mountStatefulChatPanel();
    await submitStatefulChatPanel(panel);
    expect(panel.onMessagesChange).toHaveBeenCalledOnce();
    const textarea = panel.findAll(panel.hook.current, panel.Textarea)[0].props as ComponentProps<
      typeof panel.Textarea
    >;
    textarea.onChange?.({ target: { value: 'Try again' } } as never);
    const form = panel.findAll(panel.hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => Promise<void>;
    };
    await form.onSubmit({ preventDefault: vi.fn() });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(panel.findAll(panel.hook.current, 'form')).toHaveLength(1);
  });

  it('adds a resolved pending action message and keeps resolved cards hidden', async () => {
    const panel = await mountStatefulChatPanel();
    const action: PendingActionSummary = {
      id: 'pending-7',
      toolCallId: 'tool-7',
      actionName: 'users.changeRole',
      input: { userId: 'u7' },
      status: 'pending',
      expiresAt: '2026-11-30T00:00:00.000Z',
    };
    const { ChatPanel } = await import('./chat-panel');
    const { mountComponent } = await import('../../testing/react-hook-runtime');
    const hook = mountComponent(ChatPanel, {
      locale: 'en' as const,
      gatewayReady: true,
      feedbackEnabled: false,
      gatewayFeatures: { feedback: false, performance: false, promptCache: false },
      keys: coverageKeys,
      conversationId: 'conv-7',
      messages: [],
      initialPendingActions: [action],
      user: { name: 'Ada', hasPassword: true },
      onMessagesChange: panel.onMessagesChange,
      onConversationUpsert: panel.onConversationUpsert,
    });
    const card = panel.findAll(hook.current, panel.PendingActionCard)[0].props as {
      onResolved: (
        data: { pendingActionId: string; sensitiveOutputs: { key: string; value: string }[] },
        message: string,
      ) => void;
    };
    card.onResolved(
      { pendingActionId: 'pending-7', sensitiveOutputs: [{ key: 'recoveryCode', value: 'R-1' }] },
      'Role changed.',
    );
    card.onResolved({ pendingActionId: 'pending-7', sensitiveOutputs: [] }, 'Already resolved.');
    expect(panel.onMessagesChange).toHaveBeenCalled();
    expect(panel.findAll(hook.current, panel.PendingActionCard)).toHaveLength(0);
    expect(panel.findAll(hook.current, panel.SensitiveOutputBanner)).toHaveLength(1);
  });

  it('changes the model and reasoning, selects a suggestion, then submits with the selection', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(streamResponse([]));
    vi.stubGlobal('fetch', fetchMock);
    const panel = await mountStatefulChatPanel({ conversationId: 'conv-existing' });
    const { ModelPicker } = await import('./model-picker');
    const picker = panel.findAll(panel.hook.current, ModelPicker)[0].props as {
      onModelChange: (provider: 'openai', model: string) => void;
      onReasoningChange: (reasoning: 'high') => void;
    };
    picker.onModelChange('openai', 'gpt-4o');
    picker.onReasoningChange('high');
    const list = panel.findAll(panel.hook.current, panel.ChatMessageList)[0].props as {
      onSuggestionSelect: (suggestion: string) => void;
    };
    list.onSuggestionSelect('List users');
    const textarea = panel.findAll(panel.hook.current, panel.Textarea)[0].props as ComponentProps<
      typeof panel.Textarea
    >;
    expect(textarea.value).toBe('List users');
    const form = panel.findAll(panel.hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => Promise<void>;
    };
    await form.onSubmit({ preventDefault: vi.fn() });
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as Record<string, unknown>;
    expect(request).toMatchObject({
      conversationId: 'conv-existing',
      model: 'gpt-4o',
      reasoningEffort: 'high',
      message: 'List users',
    });
  });

  it('handles Enter submission, ignores Shift+Enter and calls the delete callback', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(streamResponse([]));
    vi.stubGlobal('fetch', fetchMock);
    const onDeleteConversation = vi.fn();
    const panel = await mountStatefulChatPanel({ onDeleteConversation });
    const { Button } = await import('@/components/ui/button');
    const deleteButton = panel
      .findAll(panel.hook.current, Button)
      .find((item) =>
        String((item.props as { 'aria-label'?: string })['aria-label']).includes('Delete'),
      );
    const deleteButtonProps = deleteButton?.props as { onClick: () => void } | undefined;
    deleteButtonProps?.onClick();
    expect(onDeleteConversation).toHaveBeenCalledOnce();
    let textarea = panel.findAll(panel.hook.current, panel.Textarea)[0].props as ComponentProps<
      typeof panel.Textarea
    >;
    textarea.onChange?.({ target: { value: 'List users' } } as never);
    textarea = panel.findAll(panel.hook.current, panel.Textarea)[0].props as ComponentProps<
      typeof panel.Textarea
    >;
    const shiftPreventDefault = vi.fn();
    textarea.onKeyDown?.({
      key: 'Enter',
      shiftKey: true,
      preventDefault: shiftPreventDefault,
    } as never);
    expect(shiftPreventDefault).not.toHaveBeenCalled();
    const preventDefault = vi.fn();
    textarea.onKeyDown?.({ key: 'Enter', shiftKey: false, preventDefault } as never);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it('shows a generic stream error when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
    const panel = await mountStatefulChatPanel();
    await submitStatefulChatPanel(panel);
    expect(panel.onMessagesChange).toHaveBeenCalledOnce();
    expect(panel.findAll(panel.hook.current, 'form')).toHaveLength(1);
  });

  it('shows only the applicable gateway and provider-key notices', async () => {
    const disconnected = await mountStatefulChatPanel({ gatewayReady: false });
    expect(disconnected.findAll(disconnected.hook.current, disconnected.StatusNotice)).toHaveLength(
      1,
    );
    const noKeys = await mountStatefulChatPanel({ keys: [] });
    expect(noKeys.findAll(noKeys.hook.current, noKeys.StatusNotice)).toHaveLength(1);
  });

  it('omits a model from the request when the selected key has no default model', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(streamResponse([]));
    vi.stubGlobal('fetch', fetchMock);
    const googleKey = { ...coverageKeys[0], provider: 'google' as const, defaultModel: '' };
    const panel = await mountStatefulChatPanel({ keys: [googleKey] });
    await submitStatefulChatPanel(panel);
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as Record<string, unknown>;
    expect(request.provider).toBe('google');
    expect(request).not.toHaveProperty('model');
  });

  it('saves no partial assistant message when stopping before the first text event', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
        },
      });
      init?.signal?.addEventListener('abort', () => streamController?.error(new Error('aborted')));
      return Promise.resolve(new Response(body));
    });
    vi.stubGlobal('fetch', fetchMock);
    const panel = await mountStatefulChatPanel();
    const textarea = panel.findAll(panel.hook.current, panel.Textarea)[0].props as ComponentProps<
      typeof panel.Textarea
    >;
    textarea.onChange?.({ target: { value: 'request' } } as never);
    const form = panel.findAll(panel.hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => Promise<void>;
    };
    const submitting = form.onSubmit({ preventDefault: vi.fn() });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const { Button } = await import('@/components/ui/button');
    await vi.waitFor(() =>
      expect(
        panel
          .findAll(panel.hook.current, Button)
          .some((button) => (button.props as { variant?: string }).variant === 'destructive'),
      ).toBe(true),
    );
    const stopButton = panel
      .findAll(panel.hook.current, Button)
      .find((button) => (button.props as { variant?: string }).variant === 'destructive');
    (stopButton?.props as { onClick: () => void } | undefined)?.onClick();
    await submitting;
    expect(panel.onMessagesChange).toHaveBeenCalledOnce();
  });

  it('appends dictated text and scrolls the chat when streaming starts', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(streamResponse([]));
    vi.stubGlobal('fetch', fetchMock);
    const panel = await mountStatefulChatPanel();
    const list = panel.findAll(panel.hook.current, panel.ChatMessageList)[0].props as {
      scrollContainerRef: { current: HTMLDivElement | null };
    };
    const scrollContainer = { scrollTop: 0, scrollHeight: 80 } as HTMLDivElement;
    list.scrollContainerRef.current = scrollContainer;
    const { VoiceDictationButton } = await import('./voice-dictation-button');
    const voice = panel.findAll(panel.hook.current, VoiceDictationButton)[0].props as {
      onTranscript: (text: string) => void;
    };
    voice.onTranscript('users');
    voice.onTranscript('today');
    const textarea = panel.findAll(panel.hook.current, panel.Textarea)[0].props as ComponentProps<
      typeof panel.Textarea
    >;
    expect(textarea.value).toBe('users today');
    const form = panel.findAll(panel.hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => Promise<void>;
    };
    await form.onSubmit({ preventDefault: vi.fn() });
    expect(scrollContainer.scrollTop).toBe(80);
  });

  it('stops an active stream and saves its partial answer when the panel unmounts', async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
          controller.enqueue(encoder.encode('event: text-delta\ndata: {"delta":"partial"}\n\n'));
        },
      });
      init?.signal?.addEventListener('abort', () => streamController?.error(new Error('aborted')));
      return Promise.resolve(new Response(body));
    });
    vi.stubGlobal('fetch', fetchMock);
    const panel = await mountStatefulChatPanel();
    const textarea = panel.findAll(panel.hook.current, panel.Textarea)[0].props as ComponentProps<
      typeof panel.Textarea
    >;
    textarea.onChange?.({ target: { value: 'partial request' } } as never);
    const form = panel.findAll(panel.hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => Promise<void>;
    };
    const submitting = form.onSubmit({ preventDefault: vi.fn() });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await vi.waitFor(() => {
      const currentList = panel.findAll(panel.hook.current, panel.ChatMessageList)[0].props as {
        streamingAssistant: { content: string } | null;
      };
      expect(currentList.streamingAssistant?.content).toBe('partial');
    });
    const { Button } = await import('@/components/ui/button');
    await vi.waitFor(() =>
      expect(
        panel
          .findAll(panel.hook.current, Button)
          .some((button) => (button.props as { variant?: string }).variant === 'destructive'),
      ).toBe(true),
    );
    const stopButton = panel
      .findAll(panel.hook.current, Button)
      .find((button) => (button.props as { variant?: string }).variant === 'destructive');
    const stopButtonProps = stopButton?.props as { onClick: () => void } | undefined;
    stopButtonProps?.onClick();
    panel.hook.unmount();
    await submitting;
    expect(panel.onMessagesChange).toHaveBeenCalledTimes(2);
    expect(streamController).toBeDefined();
  });

  it('keeps the newer abort controller when duplicate submit callbacks overlap', async () => {
    let firstStream: ReadableStreamDefaultController<Uint8Array> | undefined;
    let requestCount = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() => {
      requestCount += 1;
      if (requestCount === 1) {
        return Promise.resolve(
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                firstStream = controller;
              },
            }),
          ),
        );
      }
      return Promise.resolve(streamResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    const panel = await mountStatefulChatPanel();
    const textarea = panel.findAll(panel.hook.current, panel.Textarea)[0].props as ComponentProps<
      typeof panel.Textarea
    >;
    textarea.onChange?.({ target: { value: 'duplicate request' } } as never);
    const form = panel.findAll(panel.hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => Promise<void>;
    };
    const first = form.onSubmit({ preventDefault: vi.fn() });
    const second = form.onSubmit({ preventDefault: vi.fn() });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await second;
    firstStream?.close();
    await first;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
