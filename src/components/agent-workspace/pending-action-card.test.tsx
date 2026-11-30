import type { ComponentProps, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import {
  resolvePendingActionAction,
  type PendingActionSummary,
} from '../../actions/pending-actions';
import { agentMessages } from '../../messages';
import { findAll, flushPromises, mountComponent } from '../../testing/react-hook-runtime';
import { PendingActionCard } from './pending-action-card';

vi.mock('react', async () => (await import('../../testing/react-hook-runtime')).reactMock);
vi.mock('../../actions/pending-actions', () => ({ resolvePendingActionAction: vi.fn() }));

// Pending action shown by the inline confirmation card tests.
const pendingAction: PendingActionSummary = {
  id: 'pending-1',
  toolCallId: 'call-1',
  actionName: 'users.delete',
  input: {
    userId: 'user-42',
    revokeSessions: true,
    retryCount: 2,
    metadata: { reason: 'cleanup' },
  },
  status: 'pending',
  expiresAt: '2026-11-29T18:30:00.000Z',
};

/** Returns all text content and visible string props from a mounted tree. */
function renderText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(renderText).join(' ');
  }
  if (typeof node === 'object' && 'props' in node) {
    const props = node.props as {
      children?: ReactNode;
      description?: string;
      label?: string;
      title?: string;
    };
    return [props.title, props.description, props.label, renderText(props.children)]
      .filter((value): value is string => typeof value === 'string')
      .join(' ');
  }
  return '';
}

/** Returns the button props for the mounted confirmation card. */
function getButtons(tree: ReactNode): ComponentProps<typeof Button>[] {
  return findAll(tree, Button).map((element) => element.props as ComponentProps<typeof Button>);
}

describe('PendingActionCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['en', 'es'] as const)('renders confirmation content in %s', (locale) => {
    const hook = mountComponent(PendingActionCard, {
      locale,
      pendingAction,
      onResolved: vi.fn(),
    });
    const text = renderText(hook.current);
    const { chat } = agentMessages[locale];

    expect(text).toContain(chat.confirmationTitle);
    expect(text).toContain(chat.confirmationDescription);
    expect(text).toContain(chat.confirmationActionLabel);
    expect(text).toContain(chat.confirmationDetailsLabel);
    expect(text).toContain(agentMessages[locale].actionLabels.usersDelete);
    expect(text).not.toContain('users.delete');
    expect(text).toContain('user-42');
    expect(text).toContain('true');
    expect(text).toContain('2');
    expect(text).toContain('cleanup');
    expect(text).toContain(chat.confirmButton);
    expect(text).toContain(chat.cancelActionButton);
    hook.unmount();
  });

  it('omits empty details and formats null input as a dash', () => {
    const empty = mountComponent(PendingActionCard, {
      locale: 'en',
      pendingAction: { ...pendingAction, actionName: 'sessions.revokeAll', input: {} },
      onResolved: vi.fn(),
    });
    expect(renderText(empty.current)).toContain('revoke all');
    expect(renderText(empty.current)).not.toContain(agentMessages.en.chat.confirmationDetailsLabel);
    empty.unmount();

    const nullInput = mountComponent(PendingActionCard, {
      locale: 'en',
      pendingAction: { ...pendingAction, input: { note: null } },
      onResolved: vi.fn(),
    });
    expect(renderText(nullInput.current)).toContain('note');
    expect(renderText(nullInput.current)).toContain('—');
    nullInput.unmount();
  });

  it('falls back to a readable string for circular input values', () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;
    const hook = mountComponent(PendingActionCard, {
      locale: 'en',
      pendingAction: { ...pendingAction, input: { metadata: circular } },
      onResolved: vi.fn(),
    });

    expect(renderText(hook.current)).toContain('[object Object]');
    hook.unmount();
  });

  it('resolves a successful decision and ignores a second decision while busy', async () => {
    type ActionResult = Awaited<ReturnType<typeof resolvePendingActionAction>>;
    let resolveAction: (value: ActionResult) => void = () => undefined;
    vi.mocked(resolvePendingActionAction).mockReturnValueOnce(
      new Promise<ActionResult>((resolve) => {
        resolveAction = resolve;
      }),
    );
    const onResolved = vi.fn();
    const hook = mountComponent(PendingActionCard, { locale: 'en', pendingAction, onResolved });
    const confirm = getButtons(hook.current)[1];

    void confirm.onClick?.({} as never);
    expect(getButtons(hook.current).every((button) => button.disabled)).toBe(true);
    await getButtons(hook.current)[0].onClick?.({} as never);
    expect(resolvePendingActionAction).toHaveBeenCalledOnce();

    resolveAction({
      response: 'success',
      data: {
        pendingActionId: 'pending-1',
        actionName: 'users.delete',
        status: 'confirmed',
        sensitiveOutputs: [],
      },
      message: 'Done',
    });
    await flushPromises();
    expect(onResolved).toHaveBeenCalledWith(
      {
        pendingActionId: 'pending-1',
        actionName: 'users.delete',
        status: 'confirmed',
        sensitiveOutputs: [],
      },
      'Done',
    );
    expect(getButtons(hook.current).every((button) => !button.disabled)).toBe(true);
    hook.unmount();
  });

  it('shows returned and unexpected errors without resolving the card', async () => {
    vi.mocked(resolvePendingActionAction)
      .mockResolvedValueOnce({ response: 'error', message: 'Expired', data: null })
      .mockRejectedValueOnce(new Error('offline'));
    const onResolved = vi.fn();
    const hook = mountComponent(PendingActionCard, { locale: 'es', pendingAction, onResolved });

    await getButtons(hook.current)[1].onClick?.({} as never);
    expect(findAll(hook.current, StatusNotice)[0]?.props).toMatchObject({ title: 'Expired' });
    await getButtons(hook.current)[1].onClick?.({} as never);
    expect((findAll(hook.current, StatusNotice)[0]?.props as { title: string }).title).toBe(
      agentMessages.es.errors.unexpected,
    );
    expect(onResolved).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('shows the cancelling state while a cancel request is pending', async () => {
    type ActionResult = Awaited<ReturnType<typeof resolvePendingActionAction>>;
    let resolveAction: (value: ActionResult) => void = () => undefined;
    vi.mocked(resolvePendingActionAction).mockReturnValueOnce(
      new Promise<ActionResult>((resolve) => {
        resolveAction = resolve;
      }),
    );
    const hook = mountComponent(PendingActionCard, {
      locale: 'en',
      pendingAction,
      onResolved: vi.fn(),
    });

    void getButtons(hook.current)[0].onClick?.({} as never);
    expect(getButtons(hook.current)[0].children).toContain('Cancelling…');
    resolveAction({ response: 'error', message: 'Expired', data: null });
    await flushPromises();
    hook.unmount();
  });
});
