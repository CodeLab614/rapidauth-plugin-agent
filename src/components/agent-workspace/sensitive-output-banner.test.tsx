import type { ComponentProps, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { findAll, mountComponent } from '../../testing/react-hook-runtime';
import { agentMessages } from '../../messages';
import { SensitiveOutputBanner } from './sensitive-output-banner';

vi.mock('react', async () => (await import('../../testing/react-hook-runtime')).reactMock);

// Sensitive values shown temporarily by the banner tests.
const items = [
  { key: 'temporaryPassword', value: 'Temp#9876!' },
  { key: 'recoveryCode', value: 'REC-1234' },
];

/** Returns the buttons in the mounted banner. */
function getButtons(tree: ReactNode): ComponentProps<typeof Button>[] {
  return findAll(tree, Button).map((element) => element.props as ComponentProps<typeof Button>);
}

/** Returns the string representation of a mounted banner tree. */
function renderText(tree: ReactNode): string {
  return JSON.stringify(tree);
}

describe('SensitiveOutputBanner', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('renders nothing when no sensitive outputs are present', () => {
    const hook = mountComponent(SensitiveOutputBanner, {
      locale: 'en',
      items: [],
      onDismiss: vi.fn(),
    });

    expect(hook.current).toBeNull();
    hook.unmount();
  });

  it.each(['en', 'es'] as const)('renders warning copy and sensitive values in %s', (locale) => {
    const hook = mountComponent(SensitiveOutputBanner, { locale, items, onDismiss: vi.fn() });
    const text = renderText(hook.current);
    const { chat } = agentMessages[locale];

    expect(text).toContain(chat.sensitiveOutputTitle);
    expect(text).toContain(chat.sensitiveOutputDescription);
    expect(text).toContain(chat.copyButton);
    expect(text).toContain(chat.dismissButton);
    expect(text).toContain('temporaryPassword');
    expect(text).toContain('Temp#9876!');
    expect(text).toContain('recoveryCode');
    expect(text).toContain('REC-1234');
    hook.unmount();
  });

  it('copies a value, resets feedback, dismisses, and clears its timer on unmount', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const onDismiss = vi.fn();
    const hook = mountComponent(SensitiveOutputBanner, {
      locale: 'en',
      items: [{ key: 'temporaryPassword', value: 'secret' }],
      onDismiss,
    });

    await getButtons(hook.current)[1].onClick?.({} as never);
    expect(writeText).toHaveBeenCalledWith('secret');
    expect(getButtons(hook.current)[1].children).toContain('Copied');
    await getButtons(hook.current)[1].onClick?.({} as never);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(getButtons(hook.current)[1].children).toContain('Copy');

    getButtons(hook.current)[0].onClick?.({} as never);
    expect(onDismiss).toHaveBeenCalledOnce();
    await getButtons(hook.current)[1].onClick?.({} as never);
    expect(vi.getTimerCount()).toBe(1);
    hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores clipboard rejection and an unavailable clipboard', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('blocked'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const hook = mountComponent(SensitiveOutputBanner, {
      locale: 'en',
      items: [{ key: 'code', value: 'one-time' }],
      onDismiss: vi.fn(),
    });

    await getButtons(hook.current)[1].onClick?.({} as never);
    expect(getButtons(hook.current)[1].children).toContain('Copy');
    vi.stubGlobal('navigator', {});
    await getButtons(hook.current)[1].onClick?.({} as never);
    expect(writeText).toHaveBeenCalledOnce();
    hook.unmount();
  });
});
