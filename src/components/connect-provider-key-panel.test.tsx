import type * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import { InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Select } from '@/components/ui/select';
import { findAll, mountComponent } from '../testing/react-hook-runtime';
import { agentMessages } from '../messages';
import { ConnectProviderKeyPanel } from './connect-provider-key-panel';

const mocks = vi.hoisted(() => ({
  saveProviderKeyAction: vi.fn(),
  testProviderKeyAction: vi.fn(),
  successToast: vi.fn(),
}));

vi.mock('react', async () => {
  const { reactMock } = await import('../testing/react-hook-runtime');
  return { ...reactMock, useId: () => 'agent-key-id' };
});
vi.mock('sonner', () => ({ toast: { success: mocks.successToast } }));
vi.mock('../actions/provider-keys', () => ({
  saveProviderKeyAction: mocks.saveProviderKeyAction,
  testProviderKeyAction: mocks.testProviderKeyAction,
}));

/** Mounts the provider key panel with the fake React runtime. */
function mount(gatewayReady = true) {
  const onSaved = vi.fn();
  return mountComponent(ConnectProviderKeyPanel, {
    locale: 'en',
    gatewayReady,
    onSaved,
  });
}

/** Returns the props attached to the first matching element in the panel tree. */
function propsOf<T>(tree: React.ReactNode, type: unknown): T {
  return findAll(tree, type)[0].props as T;
}

/** Enters an API key and submits the rendered form. */
async function submit(panel: ReturnType<typeof mount>, apiKey = 'provider-secret') {
  const input = propsOf<{ onChange: (event: React.ChangeEvent<HTMLInputElement>) => void }>(
    panel.current,
    InputGroupInput,
  );
  input.onChange({ target: { value: apiKey } } as React.ChangeEvent<HTMLInputElement>);
  const form = propsOf<{ onSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void> }>(
    panel.current,
    'form',
  );
  await form.onSubmit({ preventDefault: vi.fn() } as unknown as React.FormEvent<HTMLFormElement>);
}

describe('ConnectProviderKeyPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.testProviderKeyAction.mockResolvedValue({
      response: 'success',
      data: { trialId: 'trial-1', models: [{ id: 'model-1', name: 'Model One' }] },
    });
    mocks.saveProviderKeyAction.mockResolvedValue({ response: 'success', message: 'Saved' });
  });

  it('disables submission until a key is entered and keeps the key hidden by default', () => {
    const panel = mount();
    const button = propsOf<{ disabled: boolean }>(panel.current, Button);
    const input = propsOf<{ type: string; disabled: boolean }>(panel.current, InputGroupInput);

    expect(button.disabled).toBe(true);
    expect(input.type).toBe('password');
    expect(input.disabled).toBe(false);
  });

  it('does not submit when the gateway is unavailable', async () => {
    await submit(mount(false));

    expect(mocks.testProviderKeyAction).not.toHaveBeenCalled();
  });

  it('ignores a duplicate submission while key verification is pending', async () => {
    let resolveVerification: (value: unknown) => void = () => undefined;
    mocks.testProviderKeyAction.mockReturnValue(
      new Promise((resolve) => {
        resolveVerification = resolve;
      }),
    );
    const panel = mount();
    propsOf<{ onChange: (event: React.ChangeEvent<HTMLInputElement>) => void }>(
      panel.current,
      InputGroupInput,
    ).onChange({ target: { value: 'provider-secret' } } as React.ChangeEvent<HTMLInputElement>);
    const form = propsOf<{ onSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void> }>(
      panel.current,
      'form',
    );
    const event = { preventDefault: vi.fn() } as unknown as React.FormEvent<HTMLFormElement>;
    const pending = form.onSubmit(event);
    const duplicate = propsOf<{
      onSubmit: (nextEvent: React.FormEvent<HTMLFormElement>) => Promise<void>;
    }>(panel.current, 'form');
    await duplicate.onSubmit(event);

    expect(mocks.testProviderKeyAction).toHaveBeenCalledOnce();
    expect(propsOf<{ disabled: boolean }>(panel.current, Button).disabled).toBe(true);
    resolveVerification({ response: 'error', message: 'Invalid key' });
    await pending;
    expect(propsOf<{ disabled: boolean }>(panel.current, Button).disabled).toBe(false);
  });

  it('uses a selected valid provider and ignores an invalid provider value', async () => {
    const panel = mount();
    propsOf<{ onValueChange: (value: string) => void }>(panel.current, Select).onValueChange(
      'openai',
    );
    propsOf<{ onValueChange: (value: string) => void }>(panel.current, Select).onValueChange('bad');
    await submit(panel);

    expect(mocks.testProviderKeyAction).toHaveBeenCalledWith({
      provider: 'openai',
      apiKey: 'provider-secret',
    });
  });

  it('reports a provider verification error without saving', async () => {
    mocks.testProviderKeyAction.mockResolvedValue({ response: 'error', message: 'Invalid key' });
    const panel = mount();
    await submit(panel);

    expect(propsOf<{ title: string }>(panel.current, StatusNotice).title).toBe('Invalid key');
    expect(mocks.saveProviderKeyAction).not.toHaveBeenCalled();
  });

  it('reports a missing provider model without saving', async () => {
    mocks.testProviderKeyAction.mockResolvedValue({
      response: 'success',
      data: { trialId: 'trial-1', models: [] },
    });
    const panel = mount();
    await submit(panel);

    expect(mocks.saveProviderKeyAction).not.toHaveBeenCalled();
    expect(propsOf<{ title: string }>(panel.current, StatusNotice).title).toBe(
      agentMessages.en.errors.noModels,
    );
  });

  it('reports a key save error without notifying the caller', async () => {
    mocks.saveProviderKeyAction.mockResolvedValue({ response: 'error', message: 'Save failed' });
    const panel = mount();
    await submit(panel);

    expect(mocks.saveProviderKeyAction).toHaveBeenCalledWith({
      trialId: 'trial-1',
      modelId: 'model-1',
    });
    expect(propsOf<{ title: string }>(panel.current, StatusNotice).title).toBe('Save failed');
    expect(mocks.successToast).not.toHaveBeenCalled();
  });

  it('saves the first model, clears the key, and notifies the caller', async () => {
    const panel = mount();
    await submit(panel);

    expect(mocks.saveProviderKeyAction).toHaveBeenCalledWith({
      trialId: 'trial-1',
      modelId: 'model-1',
    });
    expect(mocks.successToast).toHaveBeenCalledWith('Saved');
    expect(propsOf<{ value: string }>(panel.current, InputGroupInput).value).toBe('');
    expect(
      propsOf<{ 'aria-pressed': boolean }>(panel.current, InputGroupButton)['aria-pressed'],
    ).toBe(false);
  });

  it('shows an unexpected error when verification throws', async () => {
    mocks.testProviderKeyAction.mockRejectedValue(new Error('private failure'));
    const panel = mount();
    await submit(panel);

    expect(propsOf<{ title: string }>(panel.current, StatusNotice).title).toBe(
      agentMessages.en.errors.unexpected,
    );
    expect(mocks.saveProviderKeyAction).not.toHaveBeenCalled();
  });

  it('reveals and hides the entered key', () => {
    const panel = mount();
    const inputBefore = propsOf<{ type: string }>(panel.current, InputGroupInput);
    const reveal = propsOf<{ onClick: () => void }>(panel.current, InputGroupButton);
    expect(inputBefore.type).toBe('password');
    reveal.onClick();
    expect(propsOf<{ type: string }>(panel.current, InputGroupInput).type).toBe('text');
    propsOf<{ onClick: () => void }>(panel.current, InputGroupButton).onClick();
    expect(propsOf<{ type: string }>(panel.current, InputGroupInput).type).toBe('password');
  });
});
