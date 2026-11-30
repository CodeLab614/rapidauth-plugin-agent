'use client';

import type * as React from 'react';
import { useState } from 'react';
import { MessageSquare, SquarePen, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import { cn } from '@/lib/utils';
import { deleteConversationAction } from '../../actions/conversations';
import type { ConversationSummary } from '../../actions/conversations';
import { agentMessages } from '../../messages';

// Row of RapidAuth's AppSidebarItem (44 px, 12 px radius, muted text, sidebar-accent when active).
// The core only renders AppSidebarItem inside AppSidebar and as a route link, so the row is
// mirrored here for conversations, which are selections rather than routes.
const SIDEBAR_ROW_CLASSES =
  'relative flex h-11 shrink-0 items-center gap-3 rounded-[12px] px-3.5 select-none text-sm whitespace-nowrap text-muted-foreground transition-colors outline-none focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-muted-foreground not-data-[active=true]:hover:bg-muted hover:text-sidebar-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-foreground';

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
 * Conversations panel laid out like RapidAuth's main sidebar: the same padding,
 * a 40 px heading, rows 6 px apart with the AppSidebarItem look (new chat
 * first, then each saved conversation) and a confirmed delete per row.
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
    <div className="flex h-full min-h-0 flex-col px-[18px] pt-6 pb-[18px] text-sidebar-foreground">
      <h2 className="flex h-10 shrink-0 items-center pl-2.5 text-xl font-medium tracking-[-0.02em]">
        {copy.workspace.conversationsHeading}
      </h2>

      <nav
        aria-label={copy.workspace.conversationsHeading}
        className="mt-12 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto"
      >
        <button
          type="button"
          className={cn(SIDEBAR_ROW_CLASSES, 'w-full cursor-pointer text-left')}
          onClick={() => {
            onNewChat();
            onNavigate?.();
          }}
        >
          <span className="inline-flex shrink-0 [&_svg]:size-5">
            <SquarePen aria-hidden="true" strokeWidth={1.5} />
          </span>
          <span className="truncate">{copy.workspace.newChat}</span>
        </button>

        {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

        {conversations.length === 0 ? (
          <p className="px-3.5 py-2 text-sm text-muted-foreground">
            {copy.workspace.emptyConversations}
          </p>
        ) : (
          conversations.map((item) => {
            const isActive = item.id === activeConversationId;
            return (
              <div
                key={item.id}
                data-active={isActive ? 'true' : undefined}
                className={cn(SIDEBAR_ROW_CLASSES, 'group/conversation pr-1.5')}
              >
                <button
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    onSelectConversation(item.id);
                    onNavigate?.();
                  }}
                  className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-3 text-left outline-none"
                >
                  <span className="inline-flex shrink-0 [&_svg]:size-5">
                    <MessageSquare aria-hidden="true" strokeWidth={1.5} />
                  </span>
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
              </div>
            );
          })
        )}
      </nav>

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
