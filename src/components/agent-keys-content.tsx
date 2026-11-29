'use client';

import type * as React from 'react';
import { useRouter } from 'next/navigation';
import { StatusNotice } from '@/components/status-notice';
import type { Locale } from '@/lib/i18n/locale';
import type { DashboardViewMode } from '../actions/conversations';
import type { AgentKeysPageState, GatewayConnectionStatus } from '../keys/read-provider-keys';
import { agentMessages } from '../messages';
import { ConnectProviderKeyPanel } from './connect-provider-key-panel';
import { DashboardViewTogglePanel } from './dashboard-view-toggle-panel';
import { SavedProviderKeysPanel } from './saved-provider-keys-panel';

// Maps snake_case gateway statuses to camelCase i18n catalog keys.
const GATEWAY_STATUS_COPY_KEY: Record<
  GatewayConnectionStatus,
  'ready' | 'notConfigured' | 'invalidConfig' | 'unreachable' | 'keyMismatch'
> = {
  ready: 'ready',
  not_configured: 'notConfigured',
  invalid_config: 'invalidConfig',
  unreachable: 'unreachable',
  key_mismatch: 'keyMismatch',
};

// Props accepted by the main client container for the AI Agent provider keys view.
export interface AgentKeysContentProps {
  locale: Locale;
  initialState: AgentKeysPageState;
  dashboardView: DashboardViewMode;
}

/**
 * Composes the gateway error notice (when offline), the dashboard view switcher,
 * the provider key connection panel, and the saved provider keys panel in the
 * full-width RapidAuth panel grid.
 */
export function AgentKeysContent({
  locale,
  initialState,
  dashboardView,
}: AgentKeysContentProps): React.JSX.Element {
  const router = useRouter();
  const copy = agentMessages[locale];
  const gatewayReady = initialState.gatewayStatus === 'ready';
  const hasProviderKeys = initialState.keys.length > 0;
  const gatewayCopy = copy.gateway[GATEWAY_STATUS_COPY_KEY[initialState.gatewayStatus]];
  const gatewayDescription =
    initialState.gatewayStatus === 'not_configured'
      ? gatewayCopy.description.replace('{variables}', initialState.missingVariables.join(', '))
      : gatewayCopy.description;

  const handleRefresh = () => {
    router.refresh();
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {!gatewayReady ? (
        <StatusNotice
          tone="error"
          layout="stacked"
          title={gatewayCopy.title}
          description={gatewayDescription}
        />
      ) : null}

      <DashboardViewTogglePanel
        locale={locale}
        currentView={dashboardView}
        hasProviderKeys={hasProviderKeys}
      />

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
        <ConnectProviderKeyPanel
          locale={locale}
          gatewayReady={gatewayReady}
          onSaved={handleRefresh}
        />

        <SavedProviderKeysPanel
          locale={locale}
          gatewayReady={gatewayReady}
          keys={initialState.keys}
          onChanged={handleRefresh}
        />
      </div>
    </div>
  );
}
