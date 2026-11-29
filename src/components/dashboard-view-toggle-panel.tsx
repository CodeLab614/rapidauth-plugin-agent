'use client';

import type * as React from 'react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutDashboard, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { StatusNotice } from '@/components/status-notice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import { setDashboardViewAction } from '../actions/conversations';
import type { DashboardViewMode } from '../actions/conversations';
import { agentMessages } from '../messages';

// Dashboard root path opened when switching into the AI Agent workspace view.
const DASHBOARD_ROOT_PATH = '/dashboard';

// Props accepted by the dashboard view toggle panel.
export interface DashboardViewTogglePanelProps {
  locale: Locale;
  currentView: DashboardViewMode;
}

/**
 * Lets the authenticated user switch between the classic RapidAuth dashboard and
 * the conversational AI Agent workspace view.
 */
export function DashboardViewTogglePanel({
  locale,
  currentView,
}: DashboardViewTogglePanelProps): React.JSX.Element {
  const router = useRouter();
  const copy = agentMessages[locale];
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isAgentView = currentView === 'agent';
  const nextView: DashboardViewMode = isAgentView ? 'dashboard' : 'agent';
  const activeBadgeLabel = isAgentView
    ? copy.viewToggle.activeAgent
    : copy.viewToggle.activeDashboard;
  const switchLabel = isAgentView
    ? copy.viewToggle.switchToDashboard
    : copy.viewToggle.switchToAgent;

  const handleToggleView = async () => {
    if (isUpdating) {
      return;
    }

    setErrorMessage(null);
    setIsUpdating(true);
    try {
      const result = await setDashboardViewAction({ view: nextView });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      toast.success(result.message);
      if (nextView === 'agent') {
        router.push(DASHBOARD_ROOT_PATH);
      }
      router.refresh();
    } catch {
      setErrorMessage(copy.errors.unexpected);
    } finally {
      setIsUpdating(false);
    }
  };

  let buttonIcon: React.JSX.Element;
  if (isUpdating) {
    buttonIcon = <Loader2 aria-hidden="true" className="size-4 animate-spin" />;
  } else if (isAgentView) {
    buttonIcon = <LayoutDashboard aria-hidden="true" className="size-4" />;
  } else {
    buttonIcon = <Sparkles aria-hidden="true" className="size-4" />;
  }

  return (
    <Panel className="flex flex-col gap-4">
      <PanelHeading title={copy.viewToggle.title} description={copy.viewToggle.description}>
        <Badge variant="secondary">{activeBadgeLabel}</Badge>
      </PanelHeading>

      {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={isAgentView ? 'piece' : 'default'}
          disabled={isUpdating}
          onClick={handleToggleView}
        >
          {buttonIcon}
          {isUpdating ? copy.viewToggle.switching : switchLabel}
        </Button>
      </div>
    </Panel>
  );
}
