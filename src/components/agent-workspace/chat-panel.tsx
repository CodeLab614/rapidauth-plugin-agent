'use client';

import type * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUp, KeyRound, Square, Trash2 } from 'lucide-react';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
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
import { hideCurrentTurnCards } from '../../chat/hide-current-turn-cards';
import { mapChatErrorMessage } from '../../chat/map-chat-error';
import { parseChatSseStream } from '../../chat/parse-chat-sse';
import { toToolTrace } from '../../chat/to-tool-trace';
import type { AgentProvider, ReasoningEffort } from '../../gateway/contract';
import type { AgentKeysPageState, ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';
import { ChatMessageList } from './chat-message-list';
import type { LiveToolStatus, StreamingAssistantState } from './chat-message-list';
import {
  appendDictatedText,
  mergeSensitiveOutputs,
  readHttpErrorCode,
  resolveInitialProvider,
  upsertLiveToolStatus,
} from './chat-panel-helpers';
import { useConnectedModels } from './hooks/use-connected-models';
import { PendingActionCard } from './pending-action-card';
import { SensitiveOutputBanner } from './sensitive-output-banner';
import { ModelPicker } from './model-picker';
import { SecureCard, useSecureCards } from './secure-card';
import type { SecureCardUser } from './secure-card';
import { VoiceDictationButton } from './voice-dictation-button';
import { isDictationSubmissionBlocked } from './is-dictation-submission-blocked';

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
  feedbackEnabled: boolean;
  gatewayFeatures: AgentKeysPageState['gatewayFeatures'];
  keys: ProviderKeySummary[];
  conversationId: string | null;
  conversationTitle?: string | null;
  conversationProvider?: string | null;
  conversationModel?: string | null;
  messages: ConversationMessageItem[];
  initialPendingActions?: PendingActionSummary[];
  // Name, avatar and password flag the secure cards need.
  user: SecureCardUser;
  isLoadingConversation?: boolean;
  loadError?: string | null;
  onDeleteConversation?: () => void;
  onConversationUpsert: (summary: ConversationSummary) => void;
  onMessagesChange: React.Dispatch<React.SetStateAction<ConversationMessageItem[]>>;
}

/**
 * Renders the conversation as a RapidAuth panel: a panel heading, a row of
 * filter-style Provider, Model and Reasoning pieces, the scrollable history
 * with confirmations, and a `bg-piece` composer with dictation and send.
 */
export function ChatPanel({
  locale,
  gatewayReady,
  feedbackEnabled,
  gatewayFeatures,
  keys,
  conversationId,
  conversationTitle,
  conversationProvider,
  conversationModel,
  messages,
  initialPendingActions = EMPTY_PENDING_ACTIONS,
  user,
  isLoadingConversation = false,
  loadError = null,
  onDeleteConversation,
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
  const [liveDraft, setLiveDraft] = useState<string | null>(null);
  const [isDictating, setIsDictating] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingAssistant, setStreamingAssistant] = useState<StreamingAssistantState | null>(
    null,
  );
  const [streamPendingActions, setStreamPendingActions] = useState<PendingActionSummary[]>([]);
  const [resolvedPendingIds, setResolvedPendingIds] = useState<string[]>([]);
  const [sensitiveOutputs, setSensitiveOutputs] = useState<SensitiveOutputItem[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const { cards: secureCards, openCard } = useSecureCards();
  const abortControllerRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const handleTranscript = useCallback((text: string) => {
    setDraft((previous) => appendDictatedText(previous, text));
  }, []);

  const activeProvider: AgentProvider | '' = keys.some((item) => item.provider === selectedProvider)
    ? selectedProvider
    : resolveInitialProvider(keys, conversationProvider);
  const { modelsByProvider, isLoading: isLoadingModels } = useConnectedModels(keys, gatewayReady);
  const providerModels = activeProvider ? (modelsByProvider[activeProvider] ?? []) : [];
  const activeKey = keys.find((item) => item.provider === activeProvider);
  const activeModel: string = providerModels.some((model) => model.id === selectedModel)
    ? selectedModel
    : (activeKey?.defaultModel ?? providerModels[0]?.id ?? '');

  const canCompose = gatewayReady && keys.length > 0 && !isLoadingConversation;
  const visibleError = loadError ?? streamError;
  const visiblePendingActions = [
    ...initialPendingActions,
    ...streamPendingActions.filter(
      (streamItem) =>
        !initialPendingActions.some((initialItem) => initialItem.id === streamItem.id),
    ),
  ].filter((item) => !resolvedPendingIds.includes(item.id));
  // Cards opened by the reply being streamed wait until the answer is written.
  const shownPendingActions = hideCurrentTurnCards(visiblePendingActions, streamingAssistant);
  const shownSecureCards = hideCurrentTurnCards(secureCards, streamingAssistant);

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
  }, [
    messages,
    streamingAssistant,
    shownPendingActions.length,
    sensitiveOutputs.length,
    shownSecureCards.length,
  ]);

  const handleModelChange = (nextProvider: AgentProvider, modelId: string) => {
    setSelectedProvider(nextProvider);
    setSelectedModel(modelId);
  };

  const handleStop = () => {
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
    if (
      trimmed.length === 0 ||
      !canCompose ||
      isStreaming ||
      isDictationSubmissionBlocked(isDictating, liveDraft)
    ) {
      return;
    }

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
    let completedTelemetryTurnId: string | null = null;
    let streamErrored = false;

    try {
      const response = await fetch(CHAT_API_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(conversationId ? { conversationId } : {}),
          provider: activeProvider,
          ...(activeModel ? { model: activeModel } : {}),
          ...(reasoningEffort !== 'auto' ? { reasoningEffort } : {}),
          gatewayFeatures,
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
        } else if (sseEvent.event === 'secure-card') {
          openCard(sseEvent.data.toolCallId, sseEvent.data.card);
        } else if (sseEvent.event === 'sensitive-output') {
          setSensitiveOutputs((previous) => mergeSensitiveOutputs(previous, sseEvent.data.items));
        } else if (sseEvent.event === 'error') {
          streamErrored = true;
          setStreamError(mapChatErrorMessage(locale, sseEvent.data.code));
        } else {
          completedMessageId = sseEvent.data.messageId;
          completedTelemetryTurnId = sseEvent.data.telemetryTurnId ?? null;
        }
      }

      if (!streamErrored && !controller.signal.aborted) {
        const assistantMessage: ConversationMessageItem = {
          id: completedMessageId ?? `assistant-${Date.now()}`,
          role: 'assistant',
          content: accumulatedText,
          toolTrace: toToolTrace(liveTools),
          createdAt: new Date().toISOString(),
          ...(completedTelemetryTurnId ? { telemetryTurnId: completedTelemetryTurnId } : {}),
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
            toolTrace: toToolTrace(liveTools),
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
    <Panel className="flex min-h-0 min-w-0 flex-1 flex-col p-0">
      <header className="flex shrink-0 flex-col gap-2.5 px-5 pt-5 pb-2.5">
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1 [&_h2]:truncate">
            <PanelHeading title={headerTitle} description={copy.workspace.chatDescription} />
          </div>
          {onDeleteConversation ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={copy.workspace.deleteConversationAria.replace('{title}', headerTitle)}
              className="text-muted-foreground hover:text-destructive"
              onClick={onDeleteConversation}
            >
              <Trash2 strokeWidth={1.5} />
            </Button>
          ) : null}
        </div>
      </header>

      {!gatewayReady || keys.length === 0 ? (
        <div className="flex flex-col gap-2.5 px-5 py-2.5">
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
                <Button asChild size="lg">
                  <Link href={AGENT_SETTINGS_PATH}>
                    <KeyRound data-icon="inline-start" strokeWidth={1.5} />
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
        feedbackEnabled={feedbackEnabled}
        streamingAssistant={streamingAssistant}
        isLoadingConversation={isLoadingConversation}
        scrollContainerRef={scrollContainerRef}
        onSuggestionSelect={canCompose ? (suggestion) => setDraft(suggestion) : undefined}
      >
        {sensitiveOutputs.length > 0 ||
        shownPendingActions.length > 0 ||
        shownSecureCards.length > 0 ? (
          <>
            <SensitiveOutputBanner
              locale={locale}
              items={sensitiveOutputs}
              onDismiss={() => setSensitiveOutputs([])}
            />
            {shownPendingActions.map((action) => (
              <PendingActionCard
                key={action.id}
                locale={locale}
                pendingAction={action}
                onResolved={handlePendingActionResolved}
              />
            ))}
            {shownSecureCards.map((item) => (
              <SecureCard key={item.toolCallId} locale={locale} card={item.card} user={user} />
            ))}
          </>
        ) : null}
      </ChatMessageList>

      <div className="shrink-0 px-5 pt-2.5 pb-5">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2.5">
          {visibleError ? <StatusNotice tone="error" title={visibleError} /> : null}

          <form
            onSubmit={handleSubmit}
            className="flex flex-col rounded-[14px] bg-piece transition-shadow focus-within:ring-2 focus-within:ring-data-violet/45"
          >
            <Textarea
              aria-label={copy.chat.inputLabel}
              placeholder={copy.chat.inputPlaceholder}
              value={liveDraft ?? draft}
              readOnly={isDictating || liveDraft !== null}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleTextareaKeyDown}
              disabled={!canCompose || isStreaming}
              rows={1}
              className="max-h-48 min-h-14 resize-none rounded-none border-0 bg-transparent px-4 pt-3.5 pb-1 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
            <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
              <p className="hidden truncate pl-1.5 text-xs text-muted-foreground sm:block">
                {copy.chat.composerHint}
              </p>
              <div className="ml-auto flex min-w-0 items-center gap-1.5">
                <ModelPicker
                  locale={locale}
                  keys={keys}
                  modelsByProvider={modelsByProvider}
                  isLoading={isLoadingModels}
                  provider={activeProvider}
                  model={activeModel}
                  reasoningEffort={reasoningEffort}
                  disabled={isStreaming}
                  onModelChange={handleModelChange}
                  onReasoningChange={setReasoningEffort}
                />
                <VoiceDictationButton
                  locale={locale}
                  disabled={!canCompose || isStreaming}
                  provider={activeProvider}
                  model={activeModel}
                  connectedProviders={keys.map((item) => item.provider)}
                  draft={draft}
                  onLiveDraft={setLiveDraft}
                  onRecordingChange={setIsDictating}
                  onTranscript={handleTranscript}
                />
                {isStreaming ? (
                  <Button type="button" variant="destructive" onClick={handleStop}>
                    <Square data-icon="inline-start" strokeWidth={1.5} />
                    {copy.chat.stopButton}
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={
                      !canCompose ||
                      draft.trim().length === 0 ||
                      isDictationSubmissionBlocked(isDictating, liveDraft)
                    }
                  >
                    <ArrowUp data-icon="inline-start" strokeWidth={1.5} />
                    {copy.chat.sendButton}
                  </Button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </Panel>
  );
}
