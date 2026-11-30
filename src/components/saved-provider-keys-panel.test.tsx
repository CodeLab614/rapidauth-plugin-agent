import type * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import { findAll, mountComponent } from '../testing/react-hook-runtime';
import type { ProviderKeySummary } from '../keys/read-provider-keys';
import { agentMessages } from '../messages';
import { SavedProviderKeysPanel } from './saved-provider-keys-panel';

const mocks = vi.hoisted(() => ({
  deleteProviderKeyAction: vi.fn(),
}));

vi.mock('react', async () => {
  const actual = await vi.importActual('react');
  const { reactMock } = await import('../testing/react-hook-runtime');
  return { ...actual, ...reactMock };
});
vi.mock('@/components/dashboard/confirm-dialog', () => ({
  ConfirmDialog: () => null,
}));
vi.mock('../actions/provider-keys', () => ({
  deleteProviderKeyAction: mocks.deleteProviderKeyAction,
}));

const sampleKeys: ProviderKeySummary[] = [
  {
    id: 'key-1',
    provider: 'anthropic',
    last4: '4321',
    defaultModel: 'claude-sonnet-4-5',
    defaultModelName: 'Claude Sonnet 4.5',
    keyMismatch: false,
    updatedAt: '2026-11-29T04:00:00.000Z',
  },
  {
    id: 'key-2',
    provider: 'openai',
    last4: '9876',
    defaultModel: 'gpt-4.1',
    defaultModelName: 'GPT-4.1',
    keyMismatch: true,
    updatedAt: '2026-11-29T03:00:00.000Z',
  },
];

/** Mounts the saved keys panel and returns its change callback. */
function mount(keys: ProviderKeySummary[] = sampleKeys) {
  const onChanged = vi.fn();
  const panel = mountComponent(SavedProviderKeysPanel, { locale: 'en', keys, onChanged });
  return { panel, onChanged };
}

/** Returns the props attached to the first matching element in the panel tree. */
function propsOf<T>(tree: React.ReactNode, type: unknown): T {
  return findAll(tree, type)[0].props as T;
}

/** Returns the latest confirmation dialog props captured during rendering. */
function dialogProps(tree: React.ReactNode) {
  return findAll(tree, ConfirmDialog)[0].props as {
    open: boolean;
    tone: string;
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
    onOpenChange: (open: boolean) => void;
  };
}

/** Clicks the first provider removal button in the rendered panel. */
function clickFirstRemove(tree: React.ReactNode): void {
  const button = findAll(tree, Button)[0];
  const props = button.props as { onClick: () => void };
  props.onClick();
}

describe('SavedProviderKeysPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deleteProviderKeyAction.mockResolvedValue({ response: 'success', message: 'Removed' });
  });

  it('renders an empty state and a closed confirmation dialog when there are no keys', () => {
    const { panel } = mount([]);
    expect(dialogProps(panel.current)).toMatchObject({ open: false, tone: 'danger' });
  });

  it('renders each provider key with its masked suffix and correct status badge', () => {
    const { panel } = mount();
    const html = JSON.stringify(panel.current);

    expect(html).toContain('Anthropic');
    expect(html).toContain('4321');
    expect(html).toContain(agentMessages.en.saved.connectedBadge);
    expect(html).toContain('OpenAI');
    expect(html).toContain('9876');
    expect(html).toContain(agentMessages.en.saved.keyMismatchBadge);
  });

  it('does nothing when confirmation runs without a selected key', async () => {
    const { panel } = mount();
    await dialogProps(panel.current).onConfirm();

    expect(mocks.deleteProviderKeyAction).not.toHaveBeenCalled();
    expect(panel.current).toBeDefined();
  });

  it('removes the selected provider key after confirmation', async () => {
    const { panel, onChanged } = mount();
    clickFirstRemove(panel.current);

    expect(dialogProps(panel.current)).toMatchObject({
      open: true,
      title: agentMessages.en.saved.confirmRemove.title.replace('{provider}', 'Anthropic'),
      description: agentMessages.en.saved.confirmRemove.description.replace('{last4}', '4321'),
    });
    await dialogProps(panel.current).onConfirm();

    expect(mocks.deleteProviderKeyAction).toHaveBeenCalledWith({ provider: 'anthropic' });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('shows a deletion error and keeps the caller unchanged', async () => {
    mocks.deleteProviderKeyAction.mockResolvedValue({
      response: 'error',
      message: 'Cannot remove',
    });
    const { panel, onChanged } = mount();
    clickFirstRemove(panel.current);
    await dialogProps(panel.current).onConfirm();

    expect(propsOf<{ title: string }>(panel.current, StatusNotice).title).toBe('Cannot remove');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('shows an unexpected error when deletion throws', async () => {
    mocks.deleteProviderKeyAction.mockRejectedValue(new Error('private failure'));
    const { panel } = mount();
    clickFirstRemove(panel.current);
    await dialogProps(panel.current).onConfirm();

    expect(propsOf<{ title: string }>(panel.current, StatusNotice).title).toBe(
      agentMessages.en.errors.unexpected,
    );
  });

  it('clears a pending key when the dialog closes', () => {
    const { panel } = mount();
    clickFirstRemove(panel.current);
    dialogProps(panel.current).onOpenChange(true);
    expect(dialogProps(panel.current).open).toBe(true);
    dialogProps(panel.current).onOpenChange(false);

    expect(dialogProps(panel.current)).toMatchObject({ open: false, title: '', description: '' });
  });
});
