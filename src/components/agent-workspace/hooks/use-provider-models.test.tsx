import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ProviderKeySummary } from '../../../keys/read-provider-keys';
import { useProviderModels } from './use-provider-models';

vi.mock('../../../actions/provider-keys', () => ({
  listSavedProviderModelsAction: vi.fn(),
}));

const sampleKeys: ProviderKeySummary[] = [
  {
    id: 'k1',
    provider: 'anthropic',
    last4: '1234',
    defaultModel: 'claude-sonnet-4-5',
    defaultModelName: 'Claude Sonnet 4.5',
    keyMismatch: false,
    updatedAt: '2026-11-29T00:00:00.000Z',
  },
];

function Probe({
  provider,
  keys,
  gatewayReady,
}: {
  provider: 'anthropic' | 'openai' | '';
  keys: ProviderKeySummary[];
  gatewayReady: boolean;
}) {
  const result = useProviderModels(provider, keys, gatewayReady);
  return <pre>{JSON.stringify(result)}</pre>;
}

describe('useProviderModels', () => {
  it('returns an empty list when no provider is selected', () => {
    const html = renderToStaticMarkup(<Probe provider="" keys={sampleKeys} gatewayReady />);
    expect(html).toContain(
      JSON.stringify({ models: [], isLoading: false }).replace(/"/g, '&quot;'),
    );
  });

  it('returns the saved default model as immediate fallback for a connected provider', () => {
    const html = renderToStaticMarkup(
      <Probe provider="anthropic" keys={sampleKeys} gatewayReady />,
    );
    expect(html).toContain('claude-sonnet-4-5');
    expect(html).toContain('Claude Sonnet 4.5');
  });

  it('returns an empty fallback when the selected provider has no matching saved key', () => {
    const html = renderToStaticMarkup(
      <Probe provider="openai" keys={sampleKeys} gatewayReady={false} />,
    );
    expect(html).toContain(
      JSON.stringify({ models: [], isLoading: false }).replace(/"/g, '&quot;'),
    );
  });
});
