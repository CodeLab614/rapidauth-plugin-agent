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
import type { ToolTraceEntry } from '../../chat/read-only-tools';
import { agentMessages } from '../../messages';

// Status badge descriptor for one tool invocation inside a message.
export interface LiveToolStatus {
  toolCallId: string;
  toolName: string;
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
 * Converts persisted tool trace records into displayable tool status entries.
 */
function traceToToolStatuses(trace: ToolTraceEntry[]): LiveToolStatus[] {
  return trace.map((entry) => ({
    toolCallId: entry.toolCallId,
    toolName: entry.toolName,
    status: entry.ok ? 'done' : 'error',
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
        let label = chat.toolError.replace('{tool}', item.toolName);
        if (item.status === 'running') {
          label = chat.toolRunning.replace('{tool}', item.toolName);
        } else if (item.status === 'done') {
          label = chat.toolDone.replace('{tool}', item.toolName);
        } else if (item.status === 'pending_confirmation') {
          label = chat.toolPendingConfirmation.replace('{tool}', item.toolName);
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
 * Renders the scrollable conversation history, loading and empty states with
 * quick starter suggestions, RapidAuth StatusBadge tool pills, and live streaming.
 */
export function ChatMessageList({
  locale,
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
    <div ref={scrollContainerRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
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
          <Empty className="py-16">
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
                      size="sm"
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
                  <div key={message.id} className="flex flex-col items-end gap-1">
                    <span className="px-1 text-[11px] font-medium text-muted-foreground">
                      {chat.userLabel}
                    </span>
                    <div className="max-w-[85%] rounded-[16px] bg-piece px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {message.content}
                    </div>
                  </div>
                );
              }

              return (
                <div key={message.id} className="flex flex-col items-start gap-2">
                  <div className="flex items-center gap-1.5 px-1 text-[11px] font-medium text-muted-foreground">
                    <Bot aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
                    <span>{chat.assistantLabel}</span>
                  </div>
                  <ToolStatusPills locale={locale} items={traceToToolStatuses(message.toolTrace)} />
                  {message.content.length > 0 ? (
                    <div className="w-full rounded-[16px] bg-frame/70 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {message.content}
                    </div>
                  ) : null}
                </div>
              );
            })
          : null}

        {streamingAssistant ? (
          <div className="flex flex-col items-start gap-2" aria-live="polite">
            <div className="flex items-center gap-1.5 px-1 text-[11px] font-medium text-muted-foreground">
              <Bot aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
              <span>{chat.assistantLabel}</span>
            </div>
            <ToolStatusPills locale={locale} items={streamingAssistant.toolStatuses} />
            <div className="w-full rounded-[16px] bg-frame/70 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
              {streamingAssistant.content.length > 0 ? (
                streamingAssistant.content
              ) : (
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                  {chat.thinking}
                </span>
              )}
            </div>
          </div>
        ) : null}

        {!isLoadingConversation ? children : null}
      </div>
    </div>
  );
}
