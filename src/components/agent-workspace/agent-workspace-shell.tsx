'use client';

import type * as React from 'react';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { KeyRound, LayoutDashboard, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
} from '@/components/dashboard/page-header';
import { Panel } from '@/components/panel';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { Locale } from '@/lib/i18n/locale';
import { getConversationAction, setDashboardViewAction } from '../../actions/conversations';
import type { ConversationMessageItem, ConversationSummary } from '../../actions/conversations';
import type { PendingActionSummary } from '../../actions/pending-actions';
import type { AgentWorkspaceState } from '../../chat/read-workspace-state';
import { agentMessages } from '../../messages';
import { ChatPanel } from './chat-panel';
import { upsertConversation } from './chat-panel-helpers';
import { ConversationSidebar } from './conversation-sidebar';

// Dashboard root path where the AI Agent workspace replaces the classic home overview.
const DASHBOARD_ROOT_PATH = '/dashboard';

// Route where users manage connected AI provider keys.
const AGENT_SETTINGS_PATH = '/dashboard/extensions/agent';

// Props accepted by the AI Agent workspace that lives inside RapidAuth's DashboardShell.
export interface AgentWorkspaceShellProps {
  locale: Locale;
  initialState: AgentWorkspaceState;
  children: React.ReactNode;
}

/**
 * Shows the AI Agent workspace on `/dashboard` (page header, conversations
 * panel and chat panel, laid out like RapidAuth's list screens) and the
 * regular page of every other dashboard route.
 */
export function AgentWorkspaceShell({
  locale,
  initialState,
  children,
}: AgentWorkspaceShellProps): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const copy = agentMessages[locale];
  const [conversations, setConversations] = useState<ConversationSummary[]>(
    initialState.conversations,
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessageItem[]>([]);
  const [pendingActions, setPendingActions] = useState<PendingActionSummary[]>([]);
  const [switchToken, setSwitchToken] = useState(0);
  const [isLoadingConversation, setIsLoadingConversation] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conversationsOpen, setConversationsOpen] = useState(false);
  const [isSwitchingBack, setIsSwitchingBack] = useState(false);
  const loadRequestIdRef = useRef(0);

  if (pathname !== DASHBOARD_ROOT_PATH) {
    return <>{children}</>;
  }

  const activeConversation = conversations.find((item) => item.id === activeConversationId) ?? null;

  const resetActiveConversation = () => {
    loadRequestIdRef.current += 1;
    setActiveConversationId(null);
    setMessages([]);
    setPendingActions([]);
    setLoadError(null);
    setIsLoadingConversation(false);
    setSwitchToken((current) => current + 1);
  };

  const handleSelectConversation = async (conversationId: string) => {
    loadRequestIdRef.current += 1;
    const requestId = loadRequestIdRef.current;

    setActiveConversationId(conversationId);
    setMessages([]);
    setPendingActions([]);
    setLoadError(null);
    setIsLoadingConversation(true);
    setSwitchToken((current) => current + 1);

    try {
      const result = await getConversationAction({ conversationId });
      if (loadRequestIdRef.current !== requestId) {
        return;
      }

      if (result.response === 'error') {
        setLoadError(result.message);
        return;
      }

      setMessages(result.data.messages);
      setPendingActions(result.data.pendingActions);
      setConversations((previous) =>
        upsertConversation(previous, {
          id: result.data.id,
          title: result.data.title,
          provider: result.data.provider,
          model: result.data.model,
          updatedAt: result.data.updatedAt,
        }),
      );
    } catch {
      if (loadRequestIdRef.current === requestId) {
        setLoadError(copy.errors.unexpected);
      }
    } finally {
      if (loadRequestIdRef.current === requestId) {
        setIsLoadingConversation(false);
      }
    }
  };

  const handleConversationUpsert = (summary: ConversationSummary) => {
    setActiveConversationId(summary.id);
    setConversations((previous) => upsertConversation(previous, summary));
  };

  const handleConversationDeleted = (conversationId: string) => {
    setConversations((previous) => previous.filter((item) => item.id !== conversationId));
    if (activeConversationId === conversationId) {
      resetActiveConversation();
    }
  };

  const handleBackToDashboard = async () => {
    if (isSwitchingBack) {
      return;
    }

    setIsSwitchingBack(true);
    try {
      const result = await setDashboardViewAction({ view: 'dashboard' });
      if (result.response === 'error') {
        toast.error(result.message);
        return;
      }

      toast.success(result.message);
      router.refresh();
    } catch {
      toast.error(copy.errors.unexpected);
    } finally {
      setIsSwitchingBack(false);
    }
  };

  const conversationList = (onNavigate?: () => void) => (
    <ConversationSidebar
      locale={locale}
      conversations={conversations}
      activeConversationId={activeConversationId}
      onNewChat={resetActiveConversation}
      onSelectConversation={(id) => {
        void handleSelectConversation(id);
      }}
      onConversationDeleted={handleConversationDeleted}
      onNavigate={onNavigate}
    />
  );

  return (
    <div data-fill="" className="flex min-h-0 flex-1 flex-col">
      <PageHeader>
        <PageHeaderTitle>{copy.workspace.title}</PageHeaderTitle>
        <PageHeaderDescription>{copy.workspace.description}</PageHeaderDescription>
        <PageHeaderActions>
          <Button asChild variant="piece" size="lg">
            <Link href={AGENT_SETTINGS_PATH}>
              <KeyRound data-icon="inline-start" strokeWidth={1.5} />
              {copy.workspace.providerKeys}
            </Link>
          </Button>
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

      <div className="flex min-h-0 flex-1 gap-3">
        <Panel className="hidden w-[288px] shrink-0 flex-col p-0 lg:flex">
          {conversationList()}
        </Panel>

        <ChatPanel
          key={switchToken}
          locale={locale}
          gatewayReady={initialState.gatewayReady}
          keys={initialState.keys}
          conversationId={activeConversationId}
          conversationTitle={activeConversation?.title ?? null}
          conversationProvider={activeConversation?.provider ?? null}
          conversationModel={activeConversation?.model ?? null}
          messages={messages}
          initialPendingActions={pendingActions}
          isLoadingConversation={isLoadingConversation}
          loadError={loadError}
          onOpenConversations={() => setConversationsOpen(true)}
          onConversationUpsert={handleConversationUpsert}
          onMessagesChange={setMessages}
        />
      </div>

      <Sheet open={conversationsOpen} onOpenChange={setConversationsOpen}>
        <SheetContent side="left" className="w-[300px] border-0 bg-sidebar p-0 sm:max-w-xs">
          <SheetHeader className="sr-only">
            <SheetTitle>{copy.workspace.menuTitle}</SheetTitle>
            <SheetDescription>{copy.workspace.menuDescription}</SheetDescription>
          </SheetHeader>
          {conversationList(() => setConversationsOpen(false))}
        </SheetContent>
      </Sheet>
    </div>
  );
}
