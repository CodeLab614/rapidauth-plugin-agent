'use client';

import type * as React from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { KeyRound, MessageSquare, Monitor, Moon, Plus, Sparkles, Sun, Trash2 } from 'lucide-react';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { Segmented, SegmentedItem } from '@/components/segmented';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import { useMounted } from '@/hooks/use-mounted';
import type { Locale } from '@/lib/i18n/locale';
import { cn } from '@/lib/utils';
import { deleteConversationAction } from '../../actions/conversations';
import type { ConversationSummary } from '../../actions/conversations';
import { agentMessages } from '../../messages';

// Route where users manage AI provider keys and dashboard view settings.
const AGENT_SETTINGS_PATH = '/dashboard/extensions/agent';

// Supported theme names matching RapidAuth's AppSidebarThemeSelector.
type ThemeOption = 'light' | 'dark' | 'system';

// Props accepted by the AI Agent workspace conversation sidebar.
export interface ConversationSidebarProps {
  locale: Locale;
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  onNewChat: () => void;
  onSelectConversation: (conversationId: string) => void;
  onConversationDeleted: (conversationId: string) => void;
  onNavigate?: () => void;
}

/**
 * Resolves a next-themes value to one of the three supported RapidAuth theme names.
 */
function resolveThemeName(value: string | undefined): ThemeOption {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return 'system';
}

/**
 * Renders the 268 px AI Agent sidebar matching RapidAuth's AppSidebar rhythm:
 * brand header, primary new-chat control, conversation history with confirmed
 * deletion, provider keys shortcut, and the Segmented theme selector.
 */
export function ConversationSidebar({
  locale,
  conversations,
  activeConversationId,
  onNewChat,
  onSelectConversation,
  onConversationDeleted,
  onNavigate,
}: ConversationSidebarProps): React.JSX.Element {
  const copy = agentMessages[locale];
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const [pendingDelete, setPendingDelete] = useState<ConversationSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentTheme = resolveThemeName(theme);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) {
      return;
    }

    setErrorMessage(null);
    try {
      const result = await deleteConversationAction({
        conversationId: pendingDelete.id,
      });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      toast.success(result.message);
      onConversationDeleted(pendingDelete.id);
    } catch {
      setErrorMessage(copy.errors.unexpected);
    }
  };

  const deleteDescription = pendingDelete
    ? copy.workspace.confirmDelete.description.replace('{title}', pendingDelete.title)
    : '';

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-center gap-2 px-1.5 py-1">
        <Sparkles aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
        <span className="truncate text-[15px] font-medium tracking-tight">
          {copy.workspace.title}
        </span>
      </div>

      <Button
        type="button"
        variant="piece"
        size="lg"
        className="w-full justify-start"
        onClick={() => {
          onNewChat();
          onNavigate?.();
        }}
      >
        <Plus aria-hidden="true" strokeWidth={1.5} className="size-4" />
        {copy.workspace.newChat}
      </Button>

      {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <p className="px-2 text-xs font-medium text-muted-foreground">
          {copy.workspace.conversationsHeading}
        </p>

        {conversations.length === 0 ? (
          <p className="px-2 text-xs leading-relaxed text-muted-foreground">
            {copy.workspace.emptyConversations}
          </p>
        ) : (
          <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
            {conversations.map((item) => {
              const isActive = item.id === activeConversationId;

              return (
                <li
                  key={item.id}
                  className={cn(
                    'group flex items-center gap-1 rounded-xl px-2.5 py-2 transition-colors',
                    isActive
                      ? 'bg-piece text-foreground'
                      : 'text-muted-foreground hover:bg-row-hover hover:text-foreground',
                  )}
                >
                  <button
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      onSelectConversation(item.id);
                      onNavigate?.();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <MessageSquare
                      aria-hidden="true"
                      strokeWidth={1.5}
                      className="size-3.5 shrink-0 opacity-70"
                    />
                    <span className="truncate font-medium">{item.title}</span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={copy.workspace.deleteConversationAria.replace(
                      '{title}',
                      item.title,
                    )}
                    className="shrink-0 opacity-70 hover:text-destructive hover:opacity-100"
                    onClick={() => {
                      setErrorMessage(null);
                      setPendingDelete(item);
                    }}
                  >
                    <Trash2 aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2 pt-2">
        <Button asChild variant="ghost" size="sm" className="w-full justify-start">
          <Link href={AGENT_SETTINGS_PATH} onClick={onNavigate}>
            <KeyRound aria-hidden="true" strokeWidth={1.5} className="size-4" />
            {copy.workspace.providerKeys}
          </Link>
        </Button>

        {mounted ? (
          <Segmented
            aria-label={copy.workspace.themeLabel}
            display="reveal"
            value={currentTheme}
            onValueChange={setTheme}
          >
            <SegmentedItem value="light" startIcon={<Sun strokeWidth={1.5} aria-hidden="true" />}>
              {copy.workspace.themeLight}
            </SegmentedItem>
            <SegmentedItem value="dark" startIcon={<Moon strokeWidth={1.5} aria-hidden="true" />}>
              {copy.workspace.themeDark}
            </SegmentedItem>
            <SegmentedItem
              value="system"
              startIcon={<Monitor strokeWidth={1.5} aria-hidden="true" />}
            >
              {copy.workspace.themeSystem}
            </SegmentedItem>
          </Segmented>
        ) : (
          <div aria-hidden="true" className="h-12 rounded-[14px] bg-segmented" />
        )}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPendingDelete(null);
          }
        }}
        tone="danger"
        icon={Trash2}
        title={copy.workspace.confirmDelete.title}
        description={deleteDescription}
        confirmLabel={copy.workspace.confirmDelete.confirm}
        cancelLabel={copy.workspace.confirmDelete.cancel}
        loadingLabel={copy.workspace.confirmDelete.loading}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
