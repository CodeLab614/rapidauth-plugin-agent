import type * as React from 'react';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import type { PerformanceReadResult } from '../../../actions/read-performance';
import { agentMessages } from '../../../messages';

// Props of an unavailable or failed report panel.
export interface PerformanceStateProps {
  status: Exclude<PerformanceReadResult['status'], 'success'>;
  gatewayVersion?: string;
  locale: Locale;
  isPending: boolean;
  onRetry: () => void;
}

/** Shows setup, compatibility, or retry guidance without leaving a blank page. */
export function PerformanceState({
  status,
  gatewayVersion,
  locale,
  isPending,
  onRetry,
}: PerformanceStateProps): React.JSX.Element {
  const copy = agentMessages[locale].performance;
  let title = copy.empty.errorTitle;
  let description = copy.empty.errorDescription;
  if (status === 'not_configured') {
    title = copy.empty.notConfiguredTitle;
    description = copy.empty.notConfiguredDescription;
  } else if (status === 'gateway_old') {
    title = copy.empty.gatewayOldTitle;
    description = `${copy.empty.gatewayOldDescription} (${gatewayVersion ?? ''})`;
  }

  return (
    <Panel className="space-y-3">
      <PanelHeading title={title} description={description} />
      {status === 'not_configured' ? (
        <a
          className="text-sm text-link"
          href="https://github.com/CodeLab614/rapidauth-plugin-agent#langfuse-configuration"
          rel="noreferrer"
          target="_blank"
        >
          {copy.empty.notConfiguredAction}
        </a>
      ) : (
        <Button disabled={isPending} onClick={onRetry} variant="outline">
          {copy.empty.retry}
        </Button>
      )}
    </Panel>
  );
}
