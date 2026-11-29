import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../messages';
import { ConnectProviderKeyPanel } from './connect-provider-key-panel';

vi.mock('../actions/provider-keys', () => ({
  testProviderKeyAction: vi.fn(),
  saveProviderKeyAction: vi.fn(),
}));

describe('ConnectProviderKeyPanel', () => {
  it.each(['en', 'es'] as const)('renders step 1 provider and API key inputs in %s', (locale) => {
    const html = renderToStaticMarkup(
      <ConnectProviderKeyPanel locale={locale} gatewayReady onSaved={vi.fn()} />,
    );
    const { connect } = agentMessages[locale];

    expect(html).toContain(connect.title);
    expect(html).toContain(connect.description);
    expect(html).toContain(connect.providerLabel);
    expect(html).toContain(connect.apiKeyLabel);
    expect(html).toContain(connect.apiKeyHint);
    expect(html).toContain(connect.testButton);
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="off"');
    expect(html).toContain('spellCheck="false"');
  });

  it('disables form inputs when the gateway is not ready', () => {
    const html = renderToStaticMarkup(
      <ConnectProviderKeyPanel locale="en" gatewayReady={false} onSaved={vi.fn()} />,
    );

    expect(html).toContain('name="apiKey"');
    expect(html).toContain('disabled=""');
  });
});
