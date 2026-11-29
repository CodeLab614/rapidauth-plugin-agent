'use client';

import type * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUp, KeyRound, Sparkles, Square } from 'lucide-react';
import { Panel } from '@/components/panel';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { Locale } from '@/lib/i18n/locale';
import type { ConversationMessageItem, ConversationSummary } from '../../actions/conversations';
import type {
  PendingActionSummary,
  ResolvedPendingActionData,
} from '../../actions/pending-actions';
import type { SensitiveOutputItem } from '../../chat/action-tools';
import { mapChatErrorMessage } from '../../chat/map-chat-error';
import { parseChatSseStream } from '../../chat/parse-chat-sse';
import { appendDictatedText } from '../../chat/voice-recognition';
import type { AgentProvider, ReasoningEffort } from '../../gateway/contract';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';
import { ChatMessageList } from './chat-message-list';
import type { LiveToolStatus, StreamingAssistantState } from './chat-message-list';
import { ChatModelControls } from './chat-model-controls';
import {
  mergeSensitiveOutputs,
  readHttpErrorCode,
  resolveInitialProvider,
  upsertLiveToolStatus,
} from './chat-panel-helpers';
import { useProviderModels } from './hooks/use-provider-models';
import { useVoiceDictation } from './hooks/use-voice-dictation';
import { PendingActionCard } from './pending-action-card';
import { SensitiveOutputBanner } from './sensitive-output-banner';
import { VoiceDictationButton } from './voice-dictation-button';

// Endpoint serving streaming AI Agent conversations.
const CHAT_API_PATH = '/api/extensions/agent/chat';

// Route where users manage connected AI provider keys and gateway configuration.
const AGENT_SETTINGS_PATH = '/dashboard/extensions/agent';

// Stable empty fallback used when no initial pending confirmation cards are supplied.
const EMPTY_PENDING_ACTIONS: PendingActionSummary[] = [];

// Props accepted by the main conversational chat panel.
export interface ChatPanelProps {
  locale: Locale;
  gatewayReady: boolean;
  keys: ProviderKeySummary[];
  conversationId: string | null;
  conversationTitle?: string | null;
  conversationProvider?: string | null;
  conversationModel?: string | null;
  messages: ConversationMessageItem[];
  initialPendingActions?: PendingActionSummary[];
  isLoadingConversation?: boolean;
  loadError?: string | null;
  onConversationUpsert: (summary: ConversationSummary) => void;
  onMessagesChange: React.Dispatch<React.SetStateAction<ConversationMessageItem[]>>;
}

/**
 * Renders the borderless conversational AI Agent panel following RapidAuth's
 * layered surface design (ADR 0016), with live Provider, Model, and Reasoning
 * selectors, scrollable history, SSE streaming, confirmation cards, and voice.
 */
export function ChatPanel({
  locale,
  gatewayReady,
  keys,
  conversationId,
  conversationTitle,
  conversationProvider,
  conversationModel,
  messages,
  initialPendingActions = EMPTY_PENDING_ACTIONS,
  isLoadingConversation = false,
  loadError = null,
  onConversationUpsert,
  onMessagesChange,
}: ChatPanelProps): React.JSX.Element {
  const router = useRouter();
  const copy = agentMessages[locale];
  const [selectedProvider, setSelectedProvider] = useState<AgentProvider | ''>(() =>
    resolveInitialProvider(keys, conversationProvider),
  );
  const [selectedModel, setSelectedModel] = useState<string>(() => conversationModel ?? '');
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort>('auto');
  const [draft, setDraft] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingAssistant, setStreamingAssistant] = useState<StreamingAssistantState | null>(
    null,
  );
  const [streamPendingActions, setStreamPendingActions] = useState<PendingActionSummary[]>([]);
  const [resolvedPendingIds, setResolvedPendingIds] = useState<string[]>([]);
  const [sensitiveOutputs, setSensitiveOutputs] = useState<SensitiveOutputItem[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const handleFinalTranscript = useCallback((text: string) => {
    setDraft((previous) => appendDictatedText(previous, text));
  }, []);
  const voice = useVoiceDictation({
    locale,
    onFinalTranscript: handleFinalTranscript,
  });

  const activeProvider: AgentProvider | '' = keys.some((item) => item.provider === selectedProvider)
    ? selectedProvider
    : resolveInitialProvider(keys, conversationProvider);
  const { models: providerModels, isLoading: isLoadingModels } = useProviderModels(
    activeProvider,
    keys,
    gatewayReady,
  );
  const activeKey = keys.find((item) => item.provider === activeProvider);
  const activeModel: string = providerModels.some((model) => model.id === selectedModel)
    ? selectedModel
    : (providerModels[0]?.id ?? activeKey?.defaultModel ?? '');

  const canCompose = gatewayReady && keys.length > 0 && !isLoadingConversation;
  const visibleError = loadError ?? streamError;
  const visiblePendingActions = [
    ...initialPendingActions,
    ...streamPendingActions.filter(
      (streamItem) =>
        !initialPendingActions.some((initialItem) => initialItem.id === streamItem.id),
    ),
  ].filter((item) => !resolvedPendingIds.includes(item.id));

  useEffect(
    () => () => {
      abortControllerRef.current?.abort();
    },
    [],
  );

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages, streamingAssistant, visiblePendingActions.length, sensitiveOutputs.length]);

  const handleProviderChange = (value: string) => {
    const nextProvider = value as AgentProvider;
    setSelectedProvider(nextProvider);
    const nextKey = keys.find((item) => item.provider === nextProvider);
    setSelectedModel(nextKey?.defaultModel ?? '');
  };

  const handleStop = () => {
    voice.stop();
    abortControllerRef.current?.abort();
  };

  const handlePendingActionResolved = (
    result: ResolvedPendingActionData,
    resultMessage: string,
  ) => {
    setResolvedPendingIds((previous) =>
      previous.includes(result.pendingActionId) ? previous : [...previous, result.pendingActionId],
    );
    setStreamPendingActions((previous) =>
      previous.filter((item) => item.id !== result.pendingActionId),
    );
    if (result.sensitiveOutputs.length > 0) {
      setSensitiveOutputs((previous) => mergeSensitiveOutputs(previous, result.sensitiveOutputs));
    }
    const assistantMessage: ConversationMessageItem = {
      id: `pending-resolved-${result.pendingActionId}`,
      role: 'assistant',
      content: resultMessage,
      toolTrace: [],
      createdAt: new Date().toISOString(),
    };
    onMessagesChange((previous) => [...previous, assistantMessage]);
    router.refresh();
  };

  const handleSubmit = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const trimmed = draft.trim();
    if (trimmed.length === 0 || !canCompose || isStreaming) {
      return;
    }

    voice.stop();

    const userMessage: ConversationMessageItem = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      toolTrace: [],
      createdAt: new Date().toISOString(),
    };

    setDraft('');
    setStreamError(null);
    onMessagesChange((previous) => [...previous, userMessage]);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);
    setStreamingAssistant({ content: '', toolStatuses: [] });

    let accumulatedText = '';
    let liveTools: LiveToolStatus[] = [];
    let latestConversation: ConversationSummary | null = null;
    let completedMessageId: string | null = null;
    let streamErrored = false;

    try {
      const response = await fetch(CHAT_API_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(conversationId ? { conversationId } : {}),
          ...(activeProvider ? { provider: activeProvider } : {}),
          ...(activeModel ? { model: activeModel } : {}),
          ...(reasoningEffort !== 'auto' ? { reasoningEffort } : {}),
          message: trimmed,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorCode = await readHttpErrorCode(response);
        setStreamError(mapChatErrorMessage(locale, errorCode));
        return;
      }

      if (!response.body) {
        setStreamError(copy.chat.streamErrorFallback);
        return;
      }

      for await (const sseEvent of parseChatSseStream(response.body)) {
        if (sseEvent.event === 'conversation') {
          latestConversation = {
            id: sseEvent.data.conversationId,
            title: sseEvent.data.title,
            provider: sseEvent.data.provider,
            model: sseEvent.data.model,
            updatedAt: new Date().toISOString(),
          };
          onConversationUpsert(latestConversation);
        } else if (sseEvent.event === 'text-delta') {
          accumulatedText += sseEvent.data.delta;
          setStreamingAssistant({ content: accumulatedText, toolStatuses: liveTools });
        } else if (sseEvent.event === 'tool-status') {
          liveTools = upsertLiveToolStatus(liveTools, sseEvent.data);
          setStreamingAssistant({ content: accumulatedText, toolStatuses: liveTools });
        } else if (sseEvent.event === 'confirmation-required') {
          const nextPending: PendingActionSummary = {
            id: sseEvent.data.pendingActionId,
            toolCallId: sseEvent.data.toolCallId,
            actionName: sseEvent.data.actionName,
            input: sseEvent.data.input,
            status: 'pending',
            expiresAt: sseEvent.data.expiresAt,
          };
          setStreamPendingActions((previous) =>
            previous.some((item) => item.id === nextPending.id)
              ? previous
              : [...previous, nextPending],
          );
        } else if (sseEvent.event === 'sensitive-output') {
          setSensitiveOutputs((previous) => mergeSensitiveOutputs(previous, sseEvent.data.items));
        } else if (sseEvent.event === 'error') {
          streamErrored = true;
          setStreamError(mapChatErrorMessage(locale, sseEvent.data.code));
        } else if (sseEvent.event === 'done') {
          completedMessageId = sseEvent.data.messageId;
        }
      }

      if (!streamErrored && !controller.signal.aborted) {
        const assistantMessage: ConversationMessageItem = {
          id: completedMessageId ?? `assistant-${Date.now()}`,
          role: 'assistant',
          content: accumulatedText,
          toolTrace: liveTools.map((item) => ({
            toolCallId: item.toolCallId,
            toolName: item.toolName,
            ok: item.status === 'done',
          })),
          createdAt: new Date().toISOString(),
        };
        onMessagesChange((previous) => [...previous, assistantMessage]);
        if (latestConversation) {
          onConversationUpsert({
            ...latestConversation,
            updatedAt: new Date().toISOString(),
          });
        }
      }
    } catch {
      if (controller.signal.aborted) {
        if (accumulatedText.trim().length > 0) {
          const partialMessage: ConversationMessageItem = {
            id: `assistant-${Date.now()}`,
            role: 'assistant',
            content: accumulatedText,
            toolTrace: liveTools
              .filter((item) => item.status !== 'running')
              .map((item) => ({
                toolCallId: item.toolCallId,
                toolName: item.toolName,
                ok: item.status === 'done',
              })),
            createdAt: new Date().toISOString(),
          };
          onMessagesChange((previous) => [...previous, partialMessage]);
        }
      } else {
        setStreamError(copy.chat.streamErrorFallback);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsStreaming(false);
      setStreamingAssistant(null);
    }
  };

  const handleTextareaKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  const headerTitle =
    conversationTitle && conversationTitle.trim().length > 0
      ? conversationTitle
      : copy.workspace.newChat;

  return (
    <Panel className="flex h-full min-h-0 flex-1 flex-col overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-2 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles
            aria-hidden="true"
            strokeWidth={1.5}
            className="size-4 shrink-0 text-muted-foreground"
          />
          <h1 className="truncate text-sm font-medium">{headerTitle}</h1>
        </div>

        <ChatModelControls
          locale={locale}
          keys={keys}
          activeProvider={activeProvider}
          models={providerModels}
          activeModel={activeModel}
          isLoadingModels={isLoadingModels}
          reasoningEffort={reasoningEffort}
          disabled={isStreaming}
          onProviderChange={handleProviderChange}
          onModelChange={setSelectedModel}
          onReasoningChange={setReasoningEffort}
        />
      </div>

      {!gatewayReady || keys.length === 0 ? (
        <div className="flex flex-col gap-2.5 px-5 py-2 sm:px-6">
          {!gatewayReady ? (
            <StatusNotice
              tone="error"
              layout="stacked"
              title={copy.workspace.gatewayUnavailableTitle}
              description={copy.workspace.gatewayUnavailableDescription}
              action={{
                label: copy.workspace.gatewayUnavailableAction,
                href: AGENT_SETTINGS_PATH,
              }}
            />
          ) : null}
          {keys.length === 0 ? (
            <div className="flex flex-col gap-2.5">
              <StatusNotice
                tone="error"
                layout="stacked"
                title={copy.workspace.noKeysTitle}
                description={copy.workspace.noKeysDescription}
              />
              <div>
                <Button asChild size="sm">
                  <Link href={AGENT_SETTINGS_PATH}>
                    <KeyRound aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
                    {copy.workspace.noKeysAction}
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <ChatMessageList
        locale={locale}
        messages={messages}
        streamingAssistant={streamingAssistant}
        isLoadingConversation={isLoadingConversation}
        scrollContainerRef={scrollContainerRef}
        onSuggestionSelect={canCompose ? (suggestion) => setDraft(suggestion) : undefined}
      >
        {sensitiveOutputs.length > 0 || visiblePendingActions.length > 0 ? (
          <>
            <SensitiveOutputBanner
              locale={locale}
              items={sensitiveOutputs}
              onDismiss={() => setSensitiveOutputs([])}
            />
            {visiblePendingActions.map((action) => (
              <PendingActionCard
                key={action.id}
                locale={locale}
                pendingAction={action}
                onResolved={handlePendingActionResolved}
              />
            ))}
          </>
        ) : null}
      </ChatMessageList>

      <div className="px-5 pt-2 pb-4 sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2.5">
          {visibleError ? <StatusNotice tone="error" title={visibleError} /> : null}
          {voice.error ? (
            <StatusNotice tone="error" title={copy.chat.voice.errors[voice.error]} />
          ) : null}
          {voice.isListening ? (
            <div
              aria-live="polite"
              className="flex items-center gap-2 rounded-xl bg-piece px-3 py-2 text-xs text-muted-foreground"
            >
              <span
                aria-hidden="true"
                className="size-2 shrink-0 animate-pulse rounded-full bg-destructive"
              />
              <span className="font-medium text-foreground">{copy.chat.voice.listening}</span>
              {voice.interimTranscript ? (
                <span className="truncate">{voice.interimTranscript}</span>
              ) : null}
            </div>
          ) : null}

          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 rounded-[18px] bg-piece p-2.5"
          >
            <Textarea
              aria-label={copy.chat.inputLabel}
              placeholder={copy.chat.inputPlaceholder}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleTextareaKeyDown}
              disabled={!canCompose || isStreaming}
              rows={1}
              className="max-h-40 min-h-10 resize-none border-0 bg-transparent px-2 py-2 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
            <VoiceDictationButton
              locale={locale}
              isSupported={voice.isSupported}
              isListening={voice.isListening}
              disabled={!canCompose || isStreaming}
              onToggle={voice.toggle}
            />
            {isStreaming ? (
              <Button type="button" variant="destructive" size="sm" onClick={handleStop}>
                <Square aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
                {copy.chat.stopButton}
              </Button>
            ) : (
              <Button type="submit" size="sm" disabled={!canCompose || draft.trim().length === 0}>
                <ArrowUp aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
                {copy.chat.sendButton}
              </Button>
            )}
          </form>
        </div>
      </div>
    </Panel>
  );
}
