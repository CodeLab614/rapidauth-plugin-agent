import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';
import { ChatModelControls } from './chat-model-controls';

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

describe('ChatModelControls', () => {
  it('returns null when no provider keys are connected', () => {
    const html = renderToStaticMarkup(
      <ChatModelControls
        locale="en"
        keys={[]}
        activeProvider=""
        models={[]}
        activeModel=""
        isLoadingModels={false}
        reasoningEffort="auto"
        disabled={false}
        onProviderChange={vi.fn()}
        onModelChange={vi.fn()}
        onReasoningChange={vi.fn()}
      />,
    );

    expect(html).toBe('');
  });

  it.each(['en', 'es'] as const)(
    'renders provider, model, and reasoning selectors in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <ChatModelControls
          locale={locale}
          keys={sampleKeys}
          activeProvider="anthropic"
          models={[{ id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5' }]}
          activeModel="claude-sonnet-4-5"
          isLoadingModels={false}
          reasoningEffort="medium"
          disabled={false}
          onProviderChange={vi.fn()}
          onModelChange={vi.fn()}
          onReasoningChange={vi.fn()}
        />,
      );
      const { chat } = agentMessages[locale];

      expect(html).toContain(`aria-label="${chat.providerLabel}"`);
      expect(html).toContain(`aria-label="${chat.modelLabel}"`);
      expect(html).toContain(`aria-label="${chat.reasoningLabel}"`);
    },
  );
});
