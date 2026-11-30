'use client';

import type * as React from 'react';
import { useState } from 'react';
import { MessageSquare, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { PanelHeading } from '@/components/panel-heading';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import { cn } from '@/lib/utils';
import { deleteConversationAction } from '../../actions/conversations';
import type { ConversationSummary } from '../../actions/conversations';
import { agentMessages } from '../../messages';

// Props accepted by the AI Agent conversations panel.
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
 * Lists saved conversations inside a RapidAuth panel: a panel heading with the
 * new-chat action, rows shaped like the dashboard sidebar items, and a
 * confirmed delete per conversation.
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
  const [pendingDelete, setPendingDelete] = useState<ConversationSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-col gap-2.5 px-5 pt-5 pb-2.5">
        <PanelHeading title={copy.workspace.conversationsHeading} />
        <Button
          type="button"
          variant="piece"
          size="lg"
          className="w-full justify-start px-3"
          onClick={() => {
            onNewChat();
            onNavigate?.();
          }}
        >
          <Plus data-icon="inline-start" strokeWidth={1.5} />
          {copy.workspace.newChat}
        </Button>
        {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}
      </div>

      {conversations.length === 0 ? (
        <p className="px-5 py-2 text-sm text-muted-foreground">
          {copy.workspace.emptyConversations}
        </p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3">
          {conversations.map((item) => {
            const isActive = item.id === activeConversationId;

            return (
              <li
                key={item.id}
                className={cn(
                  'group/conversation flex h-10 items-center gap-1 rounded-xl pr-1 transition-colors',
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
                  className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl pl-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-data-violet/45"
                >
                  <MessageSquare aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={copy.workspace.deleteConversationAria.replace('{title}', item.title)}
                  className="text-muted-foreground opacity-0 group-hover/conversation:opacity-100 hover:text-destructive focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                  onClick={() => {
                    setErrorMessage(null);
                    setPendingDelete(item);
                  }}
                >
                  <Trash2 strokeWidth={1.5} />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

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
