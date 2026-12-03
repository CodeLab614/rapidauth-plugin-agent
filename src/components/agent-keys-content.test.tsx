import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentKeysPageState } from '../keys/read-provider-keys';
import { agentMessages } from '../messages';
import { AgentKeysContent } from './agent-keys-content';
import type { ConnectProviderKeyPanel } from './connect-provider-key-panel';
import type { DashboardViewTogglePanel } from './dashboard-view-toggle-panel';
import type { SavedProviderKeysPanel } from './saved-provider-keys-panel';

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  captureToggle: vi.fn<(props: ComponentProps<typeof DashboardViewTogglePanel>) => void>(),
  captureConnect: vi.fn<(props: ComponentProps<typeof ConnectProviderKeyPanel>) => void>(),
  captureSaved: vi.fn<(props: ComponentProps<typeof SavedProviderKeysPanel>) => void>(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock('./dashboard-view-toggle-panel', () => ({
  DashboardViewTogglePanel: (props: ComponentProps<typeof DashboardViewTogglePanel>) => {
    mocks.captureToggle(props);
    return <div data-panel="view-toggle" />;
  },
}));
vi.mock('./connect-provider-key-panel', () => ({
  ConnectProviderKeyPanel: (props: ComponentProps<typeof ConnectProviderKeyPanel>) => {
    mocks.captureConnect(props);
    return <div data-panel="connect" />;
  },
}));
vi.mock('./saved-provider-keys-panel', () => ({
  SavedProviderKeysPanel: (props: ComponentProps<typeof SavedProviderKeysPanel>) => {
    mocks.captureSaved(props);
    return <div data-panel="saved" />;
  },
}));

const baseState: AgentKeysPageState = {
  gatewayStatus: 'ready',
  feedbackEnabled: true,
  gatewayFeatures: { feedback: true, performance: true, promptCache: true },
  missingVariables: [],
  gatewayVersion: '1.0.0',
  keys: [],
};

describe('AgentKeysContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the view toggle, connect, and saved panels when gateway is ready and wires router.refresh to child callbacks', () => {
    const html = renderToStaticMarkup(
      <AgentKeysContent locale="en" initialState={baseState} dashboardView="dashboard" />,
    );

    expect(html).not.toContain(agentMessages.en.gateway.notConfigured.title);
    expect(html).toContain('data-panel="view-toggle"');
    expect(mocks.captureToggle).toHaveBeenCalledWith({
      locale: 'en',
      currentView: 'dashboard',
      hasProviderKeys: false,
    });
    expect(mocks.captureConnect).toHaveBeenCalledWith(
      expect.objectContaining({ locale: 'en', gatewayReady: true }),
    );
    expect(mocks.captureSaved).toHaveBeenCalledWith(
      expect.objectContaining({ locale: 'en', keys: [] }),
    );

    mocks.captureConnect.mock.calls[0][0].onSaved();
    mocks.captureSaved.mock.calls[0][0].onChanged();
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });

  it('renders an error StatusNotice with missing variables when gateway is not configured', () => {
    const html = renderToStaticMarkup(
      <AgentKeysContent
        locale="es"
        dashboardView="agent"
        initialState={{
          gatewayStatus: 'not_configured',
          feedbackEnabled: false,
          gatewayFeatures: { feedback: false, performance: false, promptCache: false },
          missingVariables: ['AGENT_GATEWAY_URL', 'AGENT_GATEWAY_TOKEN'],
          gatewayVersion: null,
          keys: [],
        }}
      />,
    );

    expect(html).toContain(agentMessages.es.gateway.notConfigured.title);
    expect(html).toContain('AGENT_GATEWAY_URL, AGENT_GATEWAY_TOKEN');
    expect(mocks.captureToggle).toHaveBeenCalledWith({
      locale: 'es',
      currentView: 'agent',
      hasProviderKeys: false,
    });
    expect(mocks.captureConnect).toHaveBeenCalledWith(
      expect.objectContaining({ gatewayReady: false }),
    );
  });

  it.each([
    ['invalid_config', 'invalidConfig'],
    ['unreachable', 'unreachable'],
    ['key_mismatch', 'keyMismatch'],
  ] as const)(
    'renders the error StatusNotice when gateway status is %s',
    (gatewayStatus, messageKey) => {
      const html = renderToStaticMarkup(
        <AgentKeysContent
          locale="en"
          dashboardView="dashboard"
          initialState={{
            gatewayStatus,
            feedbackEnabled: false,
            gatewayFeatures: { feedback: false, performance: false, promptCache: false },
            missingVariables: [],
            gatewayVersion: null,
            keys: [],
          }}
        />,
      );

      expect(html).toContain(agentMessages.en.gateway[messageKey].title);
      expect(html).toContain(agentMessages.en.gateway[messageKey].description);
    },
  );
});
