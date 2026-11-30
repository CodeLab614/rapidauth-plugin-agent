'use client';

import type * as React from 'react';
import { useState } from 'react';
import { KeyRound, LayoutDashboard, Sparkles } from 'lucide-react';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { Segmented, SegmentedItem } from '@/components/segmented';
import { StatusBadge } from '@/components/status-badge';
import { StatusNotice } from '@/components/status-notice';
import type { Locale } from '@/lib/i18n/locale';
import type { DashboardViewMode } from '../actions/conversations';
import { agentMessages } from '../messages';
import { useViewSwitch } from './view-transition';

// Dashboard root path opened when switching into the AI Agent workspace view.
const DASHBOARD_ROOT_PATH = '/dashboard';

// Props accepted by the dashboard view toggle panel.
export interface DashboardViewTogglePanelProps {
  locale: Locale;
  currentView: DashboardViewMode;
  hasProviderKeys: boolean;
}

/**
 * Lets the authenticated user switch between the classic RapidAuth dashboard and
 * the conversational AI Agent workspace view once at least one provider is connected,
 * behind the animated view transition.
 */
export function DashboardViewTogglePanel({
  locale,
  currentView,
  hasProviderKeys,
}: DashboardViewTogglePanelProps): React.JSX.Element {
  const copy = agentMessages[locale];
  const { switchView, isSwitching: isUpdating } = useViewSwitch(locale);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const effectiveView: DashboardViewMode = hasProviderKeys ? currentView : 'dashboard';
  const isAgentView = effectiveView === 'agent';
  const activeBadgeLabel = isAgentView
    ? copy.viewToggle.activeAgent
    : copy.viewToggle.activeDashboard;

  const handleViewChange = async (value: string) => {
    const nextView: DashboardViewMode = value === 'agent' ? 'agent' : 'dashboard';
    if (isUpdating || nextView === effectiveView) {
      return;
    }
    if (nextView === 'agent' && !hasProviderKeys) {
      setErrorMessage(copy.errors.providerRequired);
      return;
    }

    setErrorMessage(null);
    const failure = await switchView(nextView, {
      navigateTo: nextView === 'agent' ? DASHBOARD_ROOT_PATH : undefined,
    });
    if (failure) {
      setErrorMessage(failure);
    }
  };

  return (
    <Panel className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <PanelHeading title={copy.viewToggle.title} description={copy.viewToggle.description}>
          <StatusBadge
            tone={isAgentView ? 'info' : 'neutral'}
            variant="pill"
            label={activeBadgeLabel}
          />
        </PanelHeading>

        <Segmented
          display="full"
          aria-label={copy.viewToggle.ariaLabel}
          value={effectiveView}
          disabled={isUpdating || !hasProviderKeys}
          onValueChange={(value) => {
            void handleViewChange(value);
          }}
          className="w-full shrink-0 sm:w-[280px]"
        >
          <SegmentedItem
            value="dashboard"
            startIcon={<LayoutDashboard strokeWidth={1.5} aria-hidden="true" />}
          >
            {copy.viewToggle.classicOption}
          </SegmentedItem>
          <SegmentedItem
            value="agent"
            startIcon={<Sparkles strokeWidth={1.5} aria-hidden="true" />}
          >
            {copy.viewToggle.agentOption}
          </SegmentedItem>
        </Segmented>
      </div>

      {!hasProviderKeys ? (
        <div role="note" className="flex items-start gap-3 rounded-xl bg-piece px-4 py-3 text-sm">
          <KeyRound
            aria-hidden="true"
            strokeWidth={1.5}
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="font-medium text-foreground">{copy.viewToggle.requiresProviderTitle}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.viewToggle.requiresProviderDescription}
            </p>
          </div>
        </div>
      ) : null}

      {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}
    </Panel>
  );
}
