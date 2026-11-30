import type { ComponentProps, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { rateAssistantMessageAction } from '../../actions/message-feedback';
import { agentMessages } from '../../messages';
import { findAll, flushPromises, mountComponent } from '../../testing/react-hook-runtime';
import { MessageFeedback } from './message-feedback';

vi.mock('react', async () => (await import('../../testing/react-hook-runtime')).reactMock);
vi.mock('../../actions/message-feedback', () => ({ rateAssistantMessageAction: vi.fn() }));
vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

// Reads the props for both feedback choices from the rendered message controls.
function getButtons(tree: ReactNode): ComponentProps<typeof Button>[] {
  return findAll(tree, Button).map((element) => element.props as ComponentProps<typeof Button>);
}

describe('MessageFeedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(rateAssistantMessageAction).mockResolvedValue({
      response: 'success',
      message: 'Feedback sent.',
      data: { success: true },
    });
  });

  it('sends positive feedback directly and marks the selected button', async () => {
    const hook = mountComponent(MessageFeedback, {
      locale: 'en',
      messageId: 'message-1',
    });
    const buttons = getButtons(hook.current);

    await buttons[0].onClick?.({} as never);
    await flushPromises();

    expect(rateAssistantMessageAction).toHaveBeenCalledWith({ messageId: 'message-1', value: 1 });
    expect(
      getButtons(hook.current)
        .slice(0, 2)
        .map(({ disabled, 'aria-pressed': pressed }) => [disabled, pressed]),
    ).toEqual([
      [true, true],
      [true, false],
    ]);
    hook.unmount();
  });

  it('opens the negative feedback popover, trims the comment, and disables both controls on success', async () => {
    const hook = mountComponent(MessageFeedback, {
      locale: 'es',
      messageId: 'message-2',
    });
    const buttons = getButtons(hook.current);
    await buttons[1].onClick?.({} as never);
    expect((findAll(hook.current, Popover)[0].props as ComponentProps<typeof Popover>).open).toBe(
      true,
    );

    const textarea = findAll(hook.current, Textarea)[0].props as ComponentProps<typeof Textarea>;
    textarea.onChange?.({ target: { value: '  Falló el formato  ' } } as never);
    const form = findAll(hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => void;
    };
    form.onSubmit({ preventDefault: vi.fn() });
    await flushPromises();

    expect(rateAssistantMessageAction).toHaveBeenCalledWith({
      messageId: 'message-2',
      value: -1,
      comment: 'Falló el formato',
    });
    expect(getButtons(hook.current).every((button) => button.disabled)).toBe(true);
    expect(agentMessages.es.chat.feedbackSent).toBe('Gracias por tus comentarios.');
    hook.unmount();
  });

  it('shows a translated error and keeps choices enabled when sending fails', async () => {
    vi.mocked(rateAssistantMessageAction).mockResolvedValueOnce({
      response: 'error',
      message: agentMessages.en.errors.telemetryUnavailable,
      data: null,
    });
    const hook = mountComponent(MessageFeedback, {
      locale: 'en',
      messageId: 'message-3',
    });

    await getButtons(hook.current)[0].onClick?.({} as never);
    await flushPromises();

    expect(getButtons(hook.current).every((button) => !button.disabled)).toBe(true);
    expect(JSON.stringify(hook.current)).toContain(agentMessages.en.errors.telemetryUnavailable);
    hook.unmount();
  });

  it('uses the fallback message for an empty failure and omits a blank comment', async () => {
    vi.mocked(rateAssistantMessageAction).mockResolvedValueOnce({
      response: 'error',
      message: '',
      data: null,
    });
    const hook = mountComponent(MessageFeedback, {
      locale: 'en',
      messageId: 'message-4',
    });
    const form = findAll(hook.current, 'form')[0].props as {
      onSubmit: (event: { preventDefault: () => void }) => void;
    };

    form.onSubmit({ preventDefault: vi.fn() });
    await flushPromises();

    expect(rateAssistantMessageAction).toHaveBeenCalledWith({ messageId: 'message-4', value: -1 });
    expect(JSON.stringify(hook.current)).toContain(agentMessages.en.errors.telemetryUnavailable);
    hook.unmount();
  });

  it('shows a safe translated error when the action throws', async () => {
    vi.mocked(rateAssistantMessageAction).mockRejectedValueOnce(new Error('internal detail'));
    const hook = mountComponent(MessageFeedback, {
      locale: 'en',
      messageId: 'message-5',
    });

    await getButtons(hook.current)[0].onClick?.({} as never);
    await flushPromises();

    expect(JSON.stringify(hook.current)).toContain(agentMessages.en.errors.unexpected);
    hook.unmount();
  });

  it('ignores duplicate submissions while a request is active or after a rating succeeds', async () => {
    type ActionResult = Awaited<ReturnType<typeof rateAssistantMessageAction>>;
    let resolveAction: (result: ActionResult) => void = () => undefined;
    vi.mocked(rateAssistantMessageAction).mockReturnValueOnce(
      new Promise<ActionResult>((resolve) => {
        resolveAction = resolve;
      }),
    );
    const hook = mountComponent(MessageFeedback, {
      locale: 'en',
      messageId: 'message-6',
    });

    getButtons(hook.current)[0].onClick?.({} as never);
    getButtons(hook.current)[0].onClick?.({} as never);
    expect(rateAssistantMessageAction).toHaveBeenCalledOnce();
    resolveAction({
      response: 'success',
      message: agentMessages.en.success.feedbackSent,
      data: { success: true },
    });
    await flushPromises();
    getButtons(hook.current)[0].onClick?.({} as never);

    expect(rateAssistantMessageAction).toHaveBeenCalledOnce();
    hook.unmount();
  });
});
