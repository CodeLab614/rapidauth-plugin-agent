'use client';

import type * as React from 'react';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { KeyRound, LayoutDashboard, Loader2, Menu, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { Locale } from '@/lib/i18n/locale';
import type { DashboardViewUser } from '@/lib/plugins/dashboard-view-types';
import { getConversationAction, setDashboardViewAction } from '../../actions/conversations';
import type { ConversationMessageItem, ConversationSummary } from '../../actions/conversations';
import type { PendingActionSummary } from '../../actions/pending-actions';
import type { AgentWorkspaceState } from '../../chat/read-workspace-state';
import { agentMessages } from '../../messages';
import { ChatPanel } from './chat-panel';
import { ConversationSidebar } from './conversation-sidebar';

// Dashboard root path where the AI Agent chat panel replaces the classic home overview.
const DASHBOARD_ROOT_PATH = '/dashboard';

// Route where users manage AI provider keys and dashboard view preferences.
const AGENT_SETTINGS_PATH = '/dashboard/extensions/agent';

// Props accepted by the alternative AI Agent dashboard shell.
export interface AgentWorkspaceShellProps {
  user: DashboardViewUser;
  locale: Locale;
  initialState: AgentWorkspaceState;
  children: React.ReactNode;
}

/**
 * Inserts or updates a conversation summary at the top of the sidebar list.
 */
function upsertConversation(
  list: ConversationSummary[],
  summary: ConversationSummary,
): ConversationSummary[] {
  return [summary, ...list.filter((item) => item.id !== summary.id)];
}

/**
 * Alternative dashboard shell that provides a conversational AI Agent workspace
 * on `/dashboard` while keeping every other dashboard route and the return path
 * to the classic dashboard always accessible.
 */
export function AgentWorkspaceShell({
  user,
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSwitchingBack, setIsSwitchingBack] = useState(false);
  const loadRequestIdRef = useRef(0);

  const activeConversation = conversations.find((item) => item.id === activeConversationId) ?? null;
  const isChatRoute = pathname === DASHBOARD_ROOT_PATH;

  const handleNewChat = () => {
    loadRequestIdRef.current += 1;
    setActiveConversationId(null);
    setMessages([]);
    setPendingActions([]);
    setLoadError(null);
    setIsLoadingConversation(false);
    setSwitchToken((current) => current + 1);
    if (pathname !== DASHBOARD_ROOT_PATH) {
      router.push(DASHBOARD_ROOT_PATH);
    }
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

    if (pathname !== DASHBOARD_ROOT_PATH) {
      router.push(DASHBOARD_ROOT_PATH);
    }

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
      loadRequestIdRef.current += 1;
      setActiveConversationId(null);
      setMessages([]);
      setPendingActions([]);
      setLoadError(null);
      setIsLoadingConversation(false);
      setSwitchToken((current) => current + 1);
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

  return (
    <div className="flex h-dvh min-h-0 flex-col gap-3 overflow-hidden bg-frame p-3">
      <header className="flex shrink-0 items-center justify-between gap-3 rounded-[18px] bg-sidebar px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            variant="piece"
            size="icon-sm"
            aria-label={copy.workspace.openMenu}
            className="md:hidden"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu aria-hidden="true" className="size-4" />
          </Button>
          <Link
            href={DASHBOARD_ROOT_PATH}
            className="flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-sm font-medium text-foreground transition-colors hover:bg-row-hover"
          >
            <Sparkles aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{copy.workspace.title}</span>
          </Link>
        </div>

        <div className="flex min-w-0 items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href={AGENT_SETTINGS_PATH}>
              <KeyRound aria-hidden="true" className="size-3.5" />
              {copy.workspace.providerKeys}
            </Link>
          </Button>
          <Button
            type="button"
            variant="piece"
            size="sm"
            disabled={isSwitchingBack}
            onClick={handleBackToDashboard}
          >
            {isSwitchingBack ? (
              <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
            ) : (
              <LayoutDashboard aria-hidden="true" className="size-3.5" />
            )}
            <span>
              {isSwitchingBack ? copy.viewToggle.switching : copy.workspace.backToDashboard}
            </span>
          </Button>
          <span className="hidden max-w-[160px] truncate pl-1 text-xs text-muted-foreground lg:inline">
            {user.name}
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 overflow-hidden">
        <aside className="hidden w-72 shrink-0 flex-col overflow-hidden rounded-[18px] bg-sidebar p-3 md:flex">
          <ConversationSidebar
            locale={locale}
            conversations={conversations}
            activeConversationId={activeConversationId}
            onNewChat={handleNewChat}
            onSelectConversation={(id) => {
              void handleSelectConversation(id);
            }}
            onConversationDeleted={handleConversationDeleted}
          />
        </aside>

        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetContent side="left" className="w-80 bg-sidebar p-3 sm:max-w-xs">
            <SheetHeader className="sr-only">
              <SheetTitle>{copy.workspace.menuTitle}</SheetTitle>
              <SheetDescription>{copy.workspace.menuDescription}</SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col pt-6">
              <ConversationSidebar
                locale={locale}
                conversations={conversations}
                activeConversationId={activeConversationId}
                onNewChat={handleNewChat}
                onSelectConversation={(id) => {
                  void handleSelectConversation(id);
                }}
                onConversationDeleted={handleConversationDeleted}
                onNavigate={() => setMobileMenuOpen(false)}
              />
            </div>
          </SheetContent>
        </Sheet>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {isChatRoute ? (
            <ChatPanel
              key={switchToken}
              locale={locale}
              gatewayReady={initialState.gatewayReady}
              keys={initialState.keys}
              conversationId={activeConversationId}
              conversationTitle={activeConversation?.title ?? null}
              conversationProvider={activeConversation?.provider ?? null}
              messages={messages}
              initialPendingActions={pendingActions}
              isLoadingConversation={isLoadingConversation}
              loadError={loadError}
              onConversationUpsert={handleConversationUpsert}
              onMessagesChange={setMessages}
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="flex min-h-full flex-col">{children}</div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
