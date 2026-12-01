'use client';

import type * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
} from '@/components/dashboard/page-header';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import type { DashboardViewUser } from '@/lib/plugins/dashboard-view-types';
import { deleteConversationAction, getConversationAction } from '../../actions/conversations';
import type { ConversationMessageItem, ConversationSummary } from '../../actions/conversations';
import type { PendingActionSummary } from '../../actions/pending-actions';
import { getConversationPath } from '../../chat/get-conversation-path';
import { getRouteConversationId } from '../../chat/get-route-conversation-id';
import type { AgentWorkspaceState } from '../../chat/read-workspace-state';
import { agentMessages } from '../../messages';
import { useViewSwitch } from '../view-transition';
import { ChatPanel } from './chat-panel';
import { upsertConversation } from './chat-panel-helpers';

// Dashboard home, which is the new-chat screen while the agent view is active.
const DASHBOARD_ROOT_PATH = '/dashboard';

// Route key of the new-chat screen, next to the conversation ids.
const NEW_CHAT_ROUTE_KEY = 'new';

// Props of the agent workspace inside the agent view frame.
export interface AgentWorkspaceShellProps {
  locale: Locale;
  user: DashboardViewUser;
  initialState: AgentWorkspaceState;
  conversations: ConversationSummary[];
  onConversationsChange: React.Dispatch<React.SetStateAction<ConversationSummary[]>>;
  children: React.ReactNode;
}

/**
 * Shows the AI Agent workspace on the new-chat screen (`/dashboard`) and on each
 * conversation route, and the regular page on every other route. The URL
 * decides which conversation is open, so the sidebar links mark it; a chat that
 * gets created moves the URL to its own route without reloading it.
 */
export function AgentWorkspaceShell({
  locale,
  user,
  initialState,
  conversations,
  onConversationsChange,
  children,
}: AgentWorkspaceShellProps): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const copy = agentMessages[locale];
  const routeConversationId = getRouteConversationId(pathname);
  const isWorkspaceRoute = pathname === DASHBOARD_ROOT_PATH || routeConversationId !== null;
  const routeKey = isWorkspaceRoute ? (routeConversationId ?? NEW_CHAT_ROUTE_KEY) : null;

  const [seenRouteKey, setSeenRouteKey] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessageItem[]>([]);
  const [pendingActions, setPendingActions] = useState<PendingActionSummary[]>([]);
  const [switchToken, setSwitchToken] = useState(0);
  const [isLoadingConversation, setIsLoadingConversation] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ConversationSummary | null>(null);
  const loadRequestIdRef = useRef(0);
  const { switchView, isSwitching: isSwitchingBack } = useViewSwitch(locale);

  // The route changed: open the conversation it names, or a clean new chat.
  if (routeKey !== null && routeKey !== seenRouteKey) {
    setSeenRouteKey(routeKey);
    const targetId = routeKey === NEW_CHAT_ROUTE_KEY ? null : routeKey;
    // A chat created on screen already holds its id, so its new route reloads nothing.
    if (targetId !== activeConversationId) {
      setActiveConversationId(targetId);
      setMessages([]);
      setPendingActions([]);
      setLoadError(null);
      setIsLoadingConversation(targetId !== null);
      setSwitchToken((current) => current + 1);
    }
  }

  useEffect(() => {
    if (!isLoadingConversation || activeConversationId === null) {
      return;
    }
    loadRequestIdRef.current += 1;
    const requestId = loadRequestIdRef.current;
    getConversationAction({ conversationId: activeConversationId })
      .then((result) => {
        if (loadRequestIdRef.current !== requestId) {
          return;
        }
        if (result.response === 'error') {
          setLoadError(result.message);
          return;
        }
        setMessages(result.data.messages);
        setPendingActions(result.data.pendingActions);
        onConversationsChange((previous) =>
          upsertConversation(previous, {
            id: result.data.id,
            title: result.data.title,
            provider: result.data.provider,
            model: result.data.model,
            updatedAt: result.data.updatedAt,
          }),
        );
      })
      .catch(() => {
        if (loadRequestIdRef.current === requestId) {
          setLoadError(copy.errors.unexpected);
        }
      })
      .finally(() => {
        if (loadRequestIdRef.current === requestId) {
          setIsLoadingConversation(false);
        }
      });
  }, [isLoadingConversation, activeConversationId, onConversationsChange, copy.errors.unexpected]);

  if (!isWorkspaceRoute) {
    return <>{children}</>;
  }

  const activeConversation = conversations.find((item) => item.id === activeConversationId) ?? null;

  const handleConversationUpsert = (summary: ConversationSummary) => {
    setActiveConversationId(summary.id);
    onConversationsChange((previous) => upsertConversation(previous, summary));
    const path = getConversationPath(summary.id);
    if (pathname !== path) {
      // The chat is already on screen: only the address changes, nothing reloads.
      window.history.replaceState(null, '', path);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) {
      return;
    }
    try {
      const result = await deleteConversationAction({ conversationId: pendingDelete.id });
      if (result.response === 'error') {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      onConversationsChange((previous) => previous.filter((item) => item.id !== pendingDelete.id));
      router.push(DASHBOARD_ROOT_PATH);
    } catch {
      toast.error(copy.errors.unexpected);
    }
  };

  const handleBackToDashboard = async () => {
    if (isSwitchingBack) {
      return;
    }
    const failure = await switchView('dashboard');
    if (failure) {
      toast.error(failure);
    }
  };

  return (
    <div data-fill="" className="flex min-h-0 flex-1 flex-col">
      <PageHeader>
        <PageHeaderTitle>{copy.workspace.title}</PageHeaderTitle>
        <PageHeaderDescription>{copy.workspace.description}</PageHeaderDescription>
        <PageHeaderActions>
          <Button size="lg" disabled={isSwitchingBack} onClick={handleBackToDashboard}>
            {isSwitchingBack ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <LayoutDashboard data-icon="inline-start" strokeWidth={1.5} />
            )}
            {isSwitchingBack ? copy.viewToggle.switching : copy.workspace.backToDashboard}
          </Button>
        </PageHeaderActions>
      </PageHeader>

      <ChatPanel
        key={switchToken}
        locale={locale}
        gatewayReady={initialState.gatewayReady}
        feedbackEnabled={initialState.feedbackEnabled}
        gatewayFeatures={initialState.gatewayFeatures}
        keys={initialState.keys}
        conversationId={activeConversationId}
        conversationTitle={activeConversation?.title ?? null}
        conversationProvider={activeConversation?.provider ?? null}
        conversationModel={activeConversation?.model ?? null}
        messages={messages}
        initialPendingActions={pendingActions}
        user={{ name: user.name, avatar: user.avatar, hasPassword: initialState.hasPassword }}
        isLoadingConversation={isLoadingConversation}
        loadError={loadError}
        onDeleteConversation={
          activeConversation ? () => setPendingDelete(activeConversation) : undefined
        }
        onConversationUpsert={handleConversationUpsert}
        onMessagesChange={setMessages}
      />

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
        description={
          pendingDelete
            ? copy.workspace.confirmDelete.description.replace('{title}', pendingDelete.title)
            : ''
        }
        confirmLabel={copy.workspace.confirmDelete.confirm}
        cancelLabel={copy.workspace.confirmDelete.cancel}
        loadingLabel={copy.workspace.confirmDelete.loading}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
