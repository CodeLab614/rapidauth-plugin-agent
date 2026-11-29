'use client';

import type * as React from 'react';
import { useRouter } from 'next/navigation';
import { CircleCheck } from 'lucide-react';
import { Panel } from '@/components/panel';
import { StatusNotice } from '@/components/status-notice';
import { Badge } from '@/components/ui/badge';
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
 * Composes the gateway status banner, the dashboard view toggle, the provider
 * key connection panel, and the saved provider keys panel, refreshing server
 * state after mutations.
 */
export function AgentKeysContent({
  locale,
  initialState,
  dashboardView,
}: AgentKeysContentProps): React.JSX.Element {
  const router = useRouter();
  const copy = agentMessages[locale];
  const gatewayReady = initialState.gatewayStatus === 'ready';
  const gatewayCopy = copy.gateway[GATEWAY_STATUS_COPY_KEY[initialState.gatewayStatus]];
  const gatewayDescription =
    initialState.gatewayStatus === 'not_configured'
      ? gatewayCopy.description.replace('{variables}', initialState.missingVariables.join(', '))
      : gatewayCopy.description;

  const handleRefresh = () => {
    router.refresh();
  };

  return (
    <div className="flex min-w-0 max-w-3xl flex-col gap-3">
      {gatewayReady ? (
        <Panel className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <CircleCheck
              aria-hidden="true"
              strokeWidth={1.5}
              className="mt-0.5 size-4 shrink-0 text-data-teal"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium">{gatewayCopy.title}</p>
              <p className="text-xs text-muted-foreground">{gatewayDescription}</p>
            </div>
          </div>
          {initialState.gatewayVersion ? (
            <Badge variant="secondary">
              {copy.gateway.version.replace('{version}', initialState.gatewayVersion)}
            </Badge>
          ) : null}
        </Panel>
      ) : (
        <StatusNotice
          tone="error"
          layout="stacked"
          title={gatewayCopy.title}
          description={gatewayDescription}
        />
      )}

      <DashboardViewTogglePanel locale={locale} currentView={dashboardView} />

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
  );
}
