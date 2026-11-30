import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderKeySummary } from '../../../keys/read-provider-keys';
import { flushPromises, mountComponent } from '../../../testing/react-hook-runtime';
import { useConnectedModels } from './use-connected-models';

const mocks = vi.hoisted(() => ({ listSavedProviderModelsAction: vi.fn() }));

vi.mock('react', async () => (await import('../../../testing/react-hook-runtime')).reactMock);
vi.mock('../../../actions/provider-keys', () => ({
  listSavedProviderModelsAction: mocks.listSavedProviderModelsAction,
}));

/** Builds a saved provider key summary. */
function key(provider: ProviderKeySummary['provider'], model: string): ProviderKeySummary {
  return {
    id: `key-${provider}`,
    provider,
    last4: '1234',
    defaultModel: model,
    defaultModelName: `${model} name`,
    keyMismatch: false,
    updatedAt: '2026-11-29T00:00:00.000Z',
  };
}

/** Mounts the hook with fixed arguments. */
function mount(keys: ProviderKeySummary[], gatewayReady: boolean) {
  return mountComponent(
    (props: { keys: ProviderKeySummary[]; gatewayReady: boolean }) =>
      useConnectedModels(props.keys, props.gatewayReady),
    { keys, gatewayReady },
  );
}

describe('useConnectedModels', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers each saved default and does not load while the gateway is down', () => {
    const hook = mount([key('openai', 'gpt-5'), key('google', 'gemini-3')], false);

    expect(hook.current.isLoading).toBe(false);
    expect(hook.current.modelsByProvider).toEqual({
      openai: [{ id: 'gpt-5', name: 'gpt-5 name' }],
      google: [{ id: 'gemini-3', name: 'gemini-3 name' }],
    });
    expect(mocks.listSavedProviderModelsAction).not.toHaveBeenCalled();
  });

  it('loads every provider in parallel and replaces the defaults with the lists', async () => {
    mocks.listSavedProviderModelsAction.mockImplementation(
      async ({ provider }: { provider: string }) => ({
        response: 'success',
        data: { models: [{ id: `${provider}-1`, name: `${provider} one` }] },
      }),
    );
    const hook = mount([key('openai', 'gpt-5'), key('google', 'gemini-3')], true);

    expect(hook.current.isLoading).toBe(true);
    expect(mocks.listSavedProviderModelsAction).toHaveBeenCalledWith({ provider: 'openai' });
    expect(mocks.listSavedProviderModelsAction).toHaveBeenCalledWith({ provider: 'google' });

    await flushPromises();

    expect(hook.current.isLoading).toBe(false);
    expect(hook.current.modelsByProvider).toEqual({
      openai: [{ id: 'openai-1', name: 'openai one' }],
      google: [{ id: 'google-1', name: 'google one' }],
    });
  });

  it('keeps the saved default when a list is empty, errors or throws, and still settles', async () => {
    mocks.listSavedProviderModelsAction.mockImplementation(
      async ({ provider }: { provider: string }) => {
        if (provider === 'openai') {
          return { response: 'success', data: { models: [] } };
        }
        if (provider === 'google') {
          return { response: 'error', message: 'nope' };
        }
        throw new Error('boom');
      },
    );
    const hook = mount(
      [key('openai', 'gpt-5'), key('google', 'gemini-3'), key('openrouter', 'or-1')],
      true,
    );
    await flushPromises();

    expect(hook.current.isLoading).toBe(false);
    expect(hook.current.modelsByProvider.openai).toEqual([{ id: 'gpt-5', name: 'gpt-5 name' }]);
    expect(hook.current.modelsByProvider.google).toEqual([
      { id: 'gemini-3', name: 'gemini-3 name' },
    ]);
    expect(hook.current.modelsByProvider.openrouter).toEqual([{ id: 'or-1', name: 'or-1 name' }]);
  });

  it('ignores answers that arrive after unmount', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    mocks.listSavedProviderModelsAction.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const hook = mount([key('openai', 'gpt-5')], true);
    hook.unmount();
    resolve({ response: 'success', data: { models: [{ id: 'late', name: 'Late' }] } });
    await flushPromises();
    expect(hook.current.modelsByProvider.openai).toEqual([{ id: 'gpt-5', name: 'gpt-5 name' }]);

    mocks.listSavedProviderModelsAction.mockRejectedValueOnce(new Error('late failure'));
    const second = mount([key('openai', 'gpt-5')], true);
    second.unmount();
    await flushPromises();
    expect(second.current.isLoading).toBe(true);
  });

  it('does nothing without keys', () => {
    const hook = mount([], true);
    expect(hook.current).toEqual({ modelsByProvider: {}, isLoading: false });
    expect(mocks.listSavedProviderModelsAction).not.toHaveBeenCalled();
  });
});
