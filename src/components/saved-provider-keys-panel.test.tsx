import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import type { ProviderKeySummary } from '../keys/read-provider-keys';
import { agentMessages } from '../messages';
import { SavedProviderKeysPanel } from './saved-provider-keys-panel';

const mocks = vi.hoisted(() => ({
  captureDialog: vi.fn<(props: ComponentProps<typeof ConfirmDialog>) => void>(),
  deleteProviderKeyAction: vi.fn(),
  listSavedProviderModelsAction: vi.fn(),
  updateProviderModelAction: vi.fn(),
}));

vi.mock('@/components/dashboard/confirm-dialog', () => ({
  ConfirmDialog: (props: ComponentProps<typeof ConfirmDialog>) => {
    mocks.captureDialog(props);
    return null;
  },
}));
vi.mock('../actions/provider-keys', () => ({
  deleteProviderKeyAction: mocks.deleteProviderKeyAction,
  listSavedProviderModelsAction: mocks.listSavedProviderModelsAction,
  updateProviderModelAction: mocks.updateProviderModelAction,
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

describe('SavedProviderKeysPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['en', 'es'] as const)('renders empty state when no keys are saved in %s', (locale) => {
    const html = renderToStaticMarkup(
      <SavedProviderKeysPanel locale={locale} gatewayReady keys={[]} onChanged={vi.fn()} />,
    );
    const { saved } = agentMessages[locale];

    expect(html).toContain(saved.title);
    expect(html).toContain(saved.emptyTitle);
    expect(html).toContain(saved.emptyDescription);
    expect(mocks.captureDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        open: false,
        tone: 'danger',
        confirmLabel: saved.confirmRemove.confirm,
        cancelLabel: saved.confirmRemove.cancel,
      }),
    );
  });

  it('renders connected provider rows with masked keys, active models, mismatch badge, and action controls', () => {
    const html = renderToStaticMarkup(
      <SavedProviderKeysPanel locale="en" gatewayReady keys={sampleKeys} onChanged={vi.fn()} />,
    );
    const { saved } = agentMessages.en;

    expect(html).toContain('Anthropic');
    expect(html).toContain(`${saved.maskedPrefix}4321`);
    expect(html).toContain('Claude Sonnet 4.5');
    expect(html).toContain('OpenAI');
    expect(html).toContain(`${saved.maskedPrefix}9876`);
    expect(html).toContain('GPT-4.1');
    expect(html).toContain(saved.keyMismatchBadge);
    expect(html).toContain(saved.changeModelButton);
    expect(html).toContain(saved.removeButton);
  });

  it('disables the change-model button when the gateway is not ready while keeping remove enabled', () => {
    const html = renderToStaticMarkup(
      <SavedProviderKeysPanel
        locale="en"
        gatewayReady={false}
        keys={[sampleKeys[0]]}
        onChanged={vi.fn()}
      />,
    );

    expect(html).toContain('disabled=""');
    expect(html).toContain(agentMessages.en.saved.removeButton);
  });
});
