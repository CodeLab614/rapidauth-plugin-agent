import type * as HookRuntime from './react-hook-runtime';
import type * as React from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { ConversationMessageItem } from '../actions/conversations';
import type { PendingActionSummary } from '../actions/pending-actions';
import type { ProviderKeySummary } from '../keys/read-provider-keys';
import { expect, vi } from 'vitest';

// Fake React APIs needed to mount the panel in node tests.
type ReactHookRuntime = Pick<typeof HookRuntime, 'findAll' | 'mountComponent' | 'reactMock'>;

// Test spies injected by the Vitest file keep this helper independent of Vitest.
interface ChatPanelCallbacks {
  onMessagesChange: Dispatch<SetStateAction<ConversationMessageItem[]>>;
  onMessagesChangeMock: Dispatch<SetStateAction<ConversationMessageItem[]>>;
  onConversationUpsert: () => void;
}

// Minimal Vitest callbacks used by the shared chat submission helper.
interface ChatPanelSubmitHarness {
  waitForFetch: () => Promise<void>;
  preventDefault: () => void;
}

// Optional settings passed to the stateful panel mount.
export interface ChatPanelCoverageOptions {
  onDeleteConversation?: () => void;
  conversationId?: string | null;
  conversationTitle?: string | null;
  conversationProvider?: string | null;
  conversationModel?: string | null;
  initialPendingActions?: PendingActionSummary[];
  gatewayReady?: boolean;
  feedbackEnabled?: boolean;
  gatewayFeatures?: { feedback: boolean; performance: boolean; promptCache: boolean };
  keys?: ProviderKeySummary[];
}

// Connected keys keep the composer enabled in stateful chat tests.
export const coverageKeys: ProviderKeySummary[] = [
  {
    id: 'key-1',
    provider: 'openai',
    last4: '4321',
    defaultModel: 'gpt-4.1',
    defaultModelName: 'GPT-4.1',
    keyMismatch: false,
    updatedAt: '2026-11-29T04:00:00.000Z',
  },
];

/** Converts ordered test events into a browser-readable SSE response. */
export function streamResponse(events: [string, unknown][]): Response {
  return new Response(
    events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(''),
  );
}

/** Mounts ChatPanel after the caller installs the fake React hook runtime. */
export async function mountChatPanel<TCallbacks extends ChatPanelCallbacks>(
  options: ChatPanelCoverageOptions,
  runtime: ReactHookRuntime,
  callbacks: TCallbacks,
) {
  const { ChatPanel } = await import('../components/agent-workspace/chat-panel');
  const { ChatMessageList } = await import('../components/agent-workspace/chat-message-list');
  const { PendingActionCard } = await import('../components/agent-workspace/pending-action-card');
  const { SensitiveOutputBanner } =
    await import('../components/agent-workspace/sensitive-output-banner');
  const { SecureCard } = await import('../components/agent-workspace/secure-card');
  const { Textarea } = await import('@/components/ui/textarea');
  const { Button } = await import('@/components/ui/button');
  const { StatusNotice } = await import('@/components/status-notice');
  const { PanelHeading } = await import('@/components/panel-heading');
  const hook = runtime.mountComponent(ChatPanel, {
    locale: 'en' as const,
    gatewayReady: options.gatewayReady ?? true,
    feedbackEnabled: options.feedbackEnabled ?? false,
    gatewayFeatures: options.gatewayFeatures ?? {
      feedback: false,
      performance: false,
      promptCache: false,
    },
    keys: options.keys ?? coverageKeys,
    conversationId: null,
    messages: [],
    user: { name: 'Ada', hasPassword: true },
    ...options,
    onMessagesChange: callbacks.onMessagesChangeMock,
    onConversationUpsert: callbacks.onConversationUpsert,
  });
  return {
    hook,
    findAll: runtime.findAll,
    ChatMessageList,
    PendingActionCard,
    SensitiveOutputBanner,
    SecureCard,
    Textarea,
    Button,
    StatusNotice,
    PanelHeading,
    onMessagesChange: callbacks.onMessagesChange,
    onMessagesChangeMock: callbacks.onMessagesChangeMock,
    onConversationUpsert: callbacks.onConversationUpsert,
  };
}

/** Enters a prompt and submits it through the mounted chat composer. */
export async function submitChatPanel(
  panel: Pick<Awaited<ReturnType<typeof mountChatPanel>>, 'hook' | 'findAll' | 'Textarea'>,
  harness: ChatPanelSubmitHarness,
): Promise<void> {
  const { Textarea } = await import('@/components/ui/textarea');
  const textarea = panel.findAll(panel.hook.current, Textarea)[0].props as {
    onChange?: (event: { target: { value: string } }) => void;
  };
  textarea.onChange?.({ target: { value: 'Show my dashboard' } });
  const form = panel.findAll(panel.hook.current, 'form')[0].props as {
    onSubmit: (event: { preventDefault: () => void }) => Promise<void>;
  };
  await form.onSubmit({ preventDefault: harness.preventDefault });
  await harness.waitForFetch();
}

/** Mounts ChatPanel with the fake React runtime and spies used by stateful tests. */
export async function mountStatefulChatPanel(options: ChatPanelCoverageOptions = {}) {
  vi.resetModules();
  const runtime = await import('./react-hook-runtime');
  vi.doMock('react', async () => ({
    ...(await vi.importActual<typeof React>('react')),
    ...runtime.reactMock,
  }));
  const onMessagesChangeMock = vi.fn((value: React.SetStateAction<ConversationMessageItem[]>) =>
    typeof value === 'function' ? value([]) : value,
  );
  const onConversationUpsert = vi.fn();
  const panel = await mountChatPanel(options, runtime, {
    onMessagesChange: onMessagesChangeMock,
    onMessagesChangeMock,
    onConversationUpsert,
  });
  return { ...panel, onMessagesChangeMock };
}

/** Submits the standard prompt and waits for the fetch stub to be called. */
export async function submitStatefulChatPanel(
  panel: Pick<Awaited<ReturnType<typeof mountStatefulChatPanel>>, 'hook' | 'findAll' | 'Textarea'>,
): Promise<void> {
  await submitChatPanel(panel, {
    preventDefault: vi.fn(),
    waitForFetch: () => vi.waitFor(() => expect(fetch).toHaveBeenCalled()),
  });
}
