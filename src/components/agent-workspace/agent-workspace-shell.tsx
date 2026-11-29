'use client';

import type * as React from 'react';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, Loader2, LogOut, PanelLeft, Sparkles, User } from 'lucide-react';
import { toast } from 'sonner';
import { signOut } from '@/actions/auth';
import { LanguageSelector } from '@/components/i18n';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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

// Route to the user's profile page inside the dashboard.
const PROFILE_PATH = '/dashboard/profile';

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
 * Computes two-character uppercase initials from a user's display name.
 */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'U';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

/**
 * Alternative dashboard shell that matches RapidAuth's frame, 268 px sidebar,
 * transparent top header, language selector, and account menu while hosting the
 * conversational AI Agent workspace on `/dashboard`.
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
  const initials = getInitials(user.name);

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

  const handleLogout = async () => {
    await signOut();
  };

  return (
    <div className="flex h-dvh min-h-0 overflow-hidden bg-frame p-3 md:gap-3">
      <aside className="hidden w-[268px] shrink-0 flex-col overflow-hidden rounded-[18px] bg-sidebar p-4 md:flex">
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
        <SheetContent side="left" className="w-[280px] border-0 bg-sidebar p-4 sm:max-w-xs">
          <SheetHeader className="sr-only">
            <SheetTitle>{copy.workspace.menuTitle}</SheetTitle>
            <SheetDescription>{copy.workspace.menuDescription}</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col pt-4">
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

      <main className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 min-w-0 shrink-0 items-center gap-2 px-0 sm:gap-2.5 md:px-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={copy.workspace.openMenu}
            className="size-8 text-muted-foreground hover:text-foreground md:hidden"
            onClick={() => setMobileMenuOpen(true)}
          >
            <PanelLeft aria-hidden="true" strokeWidth={1.75} className="size-4" />
          </Button>

          <Link
            href={DASHBOARD_ROOT_PATH}
            className="flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-sm font-medium text-foreground transition-colors hover:bg-row-hover md:hidden"
          >
            <Sparkles aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
            <span className="truncate">{copy.workspace.title}</span>
          </Link>

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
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
                <LayoutDashboard aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
              )}
              <span>
                {isSwitchingBack ? copy.viewToggle.switching : copy.workspace.backToDashboard}
              </span>
            </Button>

            <LanguageSelector />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={copy.workspace.accountMenu}
                  className="group/avatar-trigger ml-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Avatar className="size-9 after:border-0">
                    {user.avatar ? <AvatarImage src={user.avatar} alt={user.name} /> : null}
                    <AvatarFallback className="bg-sidebar text-[13px] text-foreground transition-colors group-data-[state=open]/avatar-trigger:bg-flyout">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={8}
                className="w-[260px] max-w-[calc(100vw-24px)] rounded-[18px] border-0 bg-flyout p-2 shadow-none ring-0"
              >
                <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-flyout-accent px-3 py-2.5">
                  <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                </div>
                <div className="flex flex-col gap-0.5 pt-2">
                  <DropdownMenuItem
                    asChild
                    className="h-9 cursor-pointer gap-2 rounded-[10px] px-3"
                  >
                    <Link href={PROFILE_PATH}>
                      <User aria-hidden="true" strokeWidth={1.5} className="size-4" />
                      <span>{copy.workspace.profile}</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      void handleLogout();
                    }}
                    className="h-9 cursor-pointer gap-2 rounded-[10px] px-3 text-destructive focus:bg-destructive/10 focus:text-destructive data-[highlighted]:bg-destructive/10"
                  >
                    <LogOut aria-hidden="true" strokeWidth={1.5} className="size-4" />
                    <span>{copy.workspace.logOut}</span>
                  </DropdownMenuItem>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-hidden">
          {isChatRoute ? (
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
              onConversationUpsert={handleConversationUpsert}
              onMessagesChange={setMessages}
            />
          ) : (
            <div className="h-full min-h-0 overflow-y-auto">
              <div className="flex min-h-full flex-col">{children}</div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
