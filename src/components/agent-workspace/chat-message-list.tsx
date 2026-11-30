'use client';

import type * as React from 'react';
import { Bot, Loader2, Sparkles } from 'lucide-react';
import { StatusBadge } from '@/components/status-badge';
import type { StatusTone } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import type { Locale } from '@/lib/i18n/locale';
import type { ConversationMessageItem } from '../../actions/conversations';
import type { ChatToolStatus } from '../../chat/parse-chat-sse';
import { getActionLabel } from '../../chat/get-action-label';
import type { ToolTraceEntry } from '../../chat/read-only-tools';
import { agentMessages } from '../../messages';
import { MarkdownMessage } from './markdown-message';
import { MessageFeedback } from './message-feedback';

// Status badge descriptor for one tool invocation inside a message.
export interface LiveToolStatus {
  toolCallId: string;
  toolName: string;
  actionName?: string;
  status: ChatToolStatus;
}

// Ephemeral assistant state updated incrementally while an SSE stream is active.
export interface StreamingAssistantState {
  content: string;
  toolStatuses: LiveToolStatus[];
}

// Props accepted by the tool status pills strip.
interface ToolStatusPillsProps {
  locale: Locale;
  items: LiveToolStatus[];
}

// Props accepted by the scrollable conversation message list.
export interface ChatMessageListProps {
  locale: Locale;
  feedbackEnabled?: boolean;
  messages: ConversationMessageItem[];
  streamingAssistant: StreamingAssistantState | null;
  isLoadingConversation: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onSuggestionSelect?: (suggestion: string) => void;
  children?: React.ReactNode;
}

// Maps tool execution statuses to RapidAuth StatusBadge tones.
const TOOL_STATUS_TONE: Record<ChatToolStatus, StatusTone> = {
  running: 'neutral',
  done: 'success',
  pending_confirmation: 'warning',
  error: 'error',
};

/**
 * Reads the pill status of a saved trace entry; an action that asked for
 * confirmation is shown as pending, never as failed.
 */
function getTraceStatus(entry: ToolTraceEntry): ChatToolStatus {
  if (entry.pendingConfirmation) {
    return 'pending_confirmation';
  }
  return entry.ok ? 'done' : 'error';
}

/**
 * Converts persisted tool trace records into displayable tool status entries.
 */
function traceToToolStatuses(trace: ToolTraceEntry[]): LiveToolStatus[] {
  return trace.map((entry) => ({
    toolCallId: entry.toolCallId,
    toolName: entry.toolName,
    actionName: entry.actionName,
    status: getTraceStatus(entry),
  }));
}

/**
 * Renders compact tool execution status pills using RapidAuth's StatusBadge component.
 */
function ToolStatusPills({ locale, items }: ToolStatusPillsProps): React.JSX.Element | null {
  if (items.length === 0) {
    return null;
  }

  const { chat } = agentMessages[locale];

  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => {
        const tool = getActionLabel(locale, item.actionName, item.toolName);
        let label = chat.toolError.replace('{tool}', tool);
        if (item.status === 'running') {
          label = chat.toolRunning.replace('{tool}', tool);
        } else if (item.status === 'done') {
          // Secure cards are opened, not checked: they run in the browser, never on the server.
          const template = item.actionName?.startsWith('ui.') ? chat.toolCardOpened : chat.toolDone;
          label = template.replace('{tool}', tool);
        } else if (item.status === 'pending_confirmation') {
          label = chat.toolPendingConfirmation.replace('{tool}', tool);
        }

        return (
          <li key={item.toolCallId}>
            <StatusBadge tone={TOOL_STATUS_TONE[item.status]} variant="pill" label={label} />
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Renders the scrollable conversation history: your messages as `bg-piece`
 * bubbles, the agent's answers as plain text on the panel, tool status badges,
 * loading and empty states with starter suggestions, and live streaming.
 */
export function ChatMessageList({
  locale,
  feedbackEnabled = false,
  messages,
  streamingAssistant,
  isLoadingConversation,
  scrollContainerRef,
  onSuggestionSelect,
  children,
}: ChatMessageListProps): React.JSX.Element {
  const { chat } = agentMessages[locale];
  const hasFooterContent = Boolean(children);

  return (
    <div ref={scrollContainerRef} className="relative min-h-0 flex-1 overflow-y-auto px-5 py-2.5">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        {isLoadingConversation ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            <span>{chat.loadingConversation}</span>
          </div>
        ) : null}

        {!isLoadingConversation &&
        messages.length === 0 &&
        !streamingAssistant &&
        !hasFooterContent ? (
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Sparkles aria-hidden="true" strokeWidth={1.5} className="size-5" />
              </EmptyMedia>
              <EmptyTitle>{chat.emptyTitle}</EmptyTitle>
              <EmptyDescription>{chat.emptyDescription}</EmptyDescription>
            </EmptyHeader>
            {onSuggestionSelect ? (
              <EmptyContent>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {Object.values(chat.suggestions).map((suggestion) => (
                    <Button
                      key={suggestion}
                      type="button"
                      variant="piece"
                      size="lg"
                      className="px-3 font-normal"
                      onClick={() => onSuggestionSelect(suggestion)}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </div>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : null}

        {!isLoadingConversation
          ? messages.map((message) => {
              if (message.role === 'user') {
                return (
                  <div key={message.id} className="flex justify-end">
                    <span className="sr-only">{chat.userLabel}</span>
                    <div className="max-w-[85%] rounded-[14px] bg-piece px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {message.content}
                    </div>
                  </div>
                );
              }

              return (
                <div key={message.id} className="flex flex-col items-start gap-2">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Bot aria-hidden="true" strokeWidth={1.5} className="size-4" />
                    <span>{chat.assistantLabel}</span>
                  </div>
                  <ToolStatusPills locale={locale} items={traceToToolStatuses(message.toolTrace)} />
                  {message.content.length > 0 ? (
                    <MarkdownMessage content={message.content} />
                  ) : null}
                  {feedbackEnabled && message.telemetryTurnId ? (
                    <MessageFeedback locale={locale} messageId={message.id} />
                  ) : null}
                </div>
              );
            })
          : null}

        {streamingAssistant ? (
          <div className="flex flex-col items-start gap-2" aria-live="polite">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Bot aria-hidden="true" strokeWidth={1.5} className="size-4" />
              <span>{chat.assistantLabel}</span>
            </div>
            <ToolStatusPills locale={locale} items={streamingAssistant.toolStatuses} />
            {streamingAssistant.content.length > 0 ? (
              <MarkdownMessage content={streamingAssistant.content} />
            ) : (
              <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                {chat.thinking}
              </span>
            )}
          </div>
        ) : null}

        {!isLoadingConversation ? children : null}
      </div>
    </div>
  );
}
