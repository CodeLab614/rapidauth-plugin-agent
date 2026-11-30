import type { ComponentProps, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Segmented } from '@/components/segmented';
import { Button } from '@/components/ui/button';
import { CommandGroup, CommandItem } from '@/components/ui/command';
import { Popover } from '@/components/ui/popover';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';
import { findAll, mountComponent } from '../../testing/react-hook-runtime';
import { ModelPicker } from './model-picker';

vi.mock('react', async () => (await import('../../testing/react-hook-runtime')).reactMock);
vi.mock('@/components/segmented', () => ({ Segmented: () => null, SegmentedItem: () => null }));
vi.mock('@/components/ui/button', () => ({ Button: () => null }));
vi.mock('@/components/ui/command', () => ({
  Command: () => null,
  CommandEmpty: () => null,
  CommandGroup: () => null,
  CommandInput: () => null,
  CommandItem: () => null,
  CommandList: () => null,
}));
vi.mock('@/components/ui/popover', () => ({
  Popover: () => null,
  PopoverContent: () => null,
  PopoverTrigger: () => null,
}));

/** Builds a saved key summary. */
function key(provider: ProviderKeySummary['provider']): ProviderKeySummary {
  return {
    id: `key-${provider}`,
    provider,
    last4: '1234',
    defaultModel: 'm',
    defaultModelName: 'M',
    keyMismatch: false,
    updatedAt: '2026-11-29T00:00:00.000Z',
  };
}

// Models per provider used by the tests.
const modelsByProvider = {
  anthropic: [
    { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
    { id: 'claude-opus-4-1', name: 'Claude Opus 4.1' },
  ],
  openai: [{ id: 'gpt-5', name: 'GPT-5' }],
};

/** Flattens the text of a React node. */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(textOf).join('');
  }
  if (node && typeof node === 'object' && 'props' in node) {
    return textOf((node as { props: { children?: ReactNode } }).props.children);
  }
  return '';
}

/** Mounts the picker with overridable props. */
function mount(overrides: Partial<ComponentProps<typeof ModelPicker>> = {}) {
  const props = {
    locale: 'en' as const,
    keys: [key('anthropic'), key('openai')],
    modelsByProvider,
    isLoading: false,
    provider: 'anthropic' as const,
    model: 'claude-opus-5-5',
    reasoningEffort: 'high' as const,
    disabled: false,
    onModelChange: vi.fn(),
    onReasoningChange: vi.fn(),
    ...overrides,
  };
  const hook = mountComponent(ModelPicker, props);
  return {
    props,
    hook,
    items: () =>
      findAll(hook.current, CommandItem).map(
        (item) => item.props as never as ComponentProps<typeof CommandItem>,
      ),
    groups: () =>
      findAll(hook.current, CommandGroup).map(
        (group) => group.props as never as ComponentProps<typeof CommandGroup>,
      ),
    trigger: () => findAll(hook.current, Button)[0].props as ComponentProps<typeof Button>,
    popover: () => findAll(hook.current, Popover)[0].props as ComponentProps<typeof Popover>,
    segmented: () => findAll(hook.current, Segmented)[0].props as ComponentProps<typeof Segmented>,
  };
}

describe('ModelPicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing without connected keys', () => {
    expect(mount({ keys: [] }).hook.current).toBeNull();
  });

  it.each(['en', 'es'] as const)(
    'shows the chosen model and effort on the trigger in %s',
    (locale) => {
      const { trigger } = mount({ locale });
      const copy = agentMessages[locale].chat;
      expect(trigger()).toMatchObject({
        disabled: false,
        'aria-label': copy.modelPicker.triggerLabel,
      });
      expect(textOf(trigger().children)).toBe(`Claude Opus 5.5${copy.reasoningOptions.high}`);
    },
  );

  it('falls back to the loading text or the raw id when the name is unknown', () => {
    expect(textOf(mount({ model: 'x', isLoading: true }).trigger().children)).toContain(
      agentMessages.en.chat.modelPicker.loading,
    );
    expect(textOf(mount({ model: 'x' }).trigger().children)).toContain('x');
    expect(textOf(mount({ provider: '', model: 'raw' }).trigger().children)).toContain('raw');
  });

  it('disables the trigger when asked', () => {
    expect(mount({ disabled: true }).trigger().disabled).toBe(true);
  });

  it('groups by provider only with several keys and sorts the models', () => {
    const several = mount();
    expect(several.groups().map((group) => group.heading)).toEqual(['Anthropic', 'OpenAI']);
    expect(several.items().map((item) => item.value)).toEqual([
      'anthropic:claude-opus-5-5',
      'anthropic:claude-opus-4-1',
      'openai:gpt-5',
    ]);

    const single = mount({ keys: [key('openai')] });
    expect(single.groups()[0].heading).toBeUndefined();
  });

  it('describes latest and earlier family models, marks the chosen one and skips others', () => {
    const { items } = mount();
    const [latest, earlier, other] = items();
    const { descriptions } = agentMessages.en.chat.modelPicker;

    expect(textOf(latest.children)).toContain(descriptions.opus);
    expect(textOf(earlier.children)).toContain(descriptions.previous);
    expect(textOf(other.children)).toBe('GPT-5');
    expect(latest['data-checked' as never]).toBe(true);
    expect(earlier['data-checked' as never]).toBe(false);
    expect(other['data-checked' as never]).toBe(false);
  });

  it('handles a provider without a loaded list', () => {
    expect(mount({ modelsByProvider: {} }).items()).toEqual([]);
  });

  it('selecting a model reports it and closes the panel', () => {
    const { props, items, popover } = mount();
    popover().onOpenChange?.(true);
    expect(popover().open).toBe(true);

    items()[2].onSelect?.('openai:gpt-5');

    expect(props.onModelChange).toHaveBeenCalledWith('openai', 'gpt-5');
    expect(popover().open).toBe(false);
  });

  it('changes the reasoning effort from the footer', () => {
    const { props, segmented } = mount();
    expect(segmented().value).toBe('high');
    (segmented() as { onValueChange: (value: string) => void }).onValueChange('low');
    expect(props.onReasoningChange).toHaveBeenCalledWith('low');
  });
});
