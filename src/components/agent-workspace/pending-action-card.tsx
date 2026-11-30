'use client';

import type * as React from 'react';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { DetailsBlock, DetailsField } from '@/components/dashboard/details-field';
import { PanelHeading } from '@/components/panel-heading';
import { StatusBadge } from '@/components/status-badge';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import { resolvePendingActionAction } from '../../actions/pending-actions';
import type {
  PendingActionSummary,
  ResolvedPendingActionData,
} from '../../actions/pending-actions';
import { getActionLabel } from '../../chat/get-action-label';
import { agentMessages } from '../../messages';

// User decision submitted from a pending confirmation card.
type PendingDecision = 'confirm' | 'cancel';

// Props accepted by the inline pending action confirmation card.
export interface PendingActionCardProps {
  locale: Locale;
  pendingAction: PendingActionSummary;
  onResolved: (result: ResolvedPendingActionData, message: string) => void;
}

/**
 * Formats an unknown pending action parameter value into a readable string for review.
 */
function formatInputValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value === null || value === undefined) {
    return '—';
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Renders an inline confirmation card using RapidAuth's PanelHeading, StatusBadge,
 * and DetailsBlock/DetailsField components. Confirming or cancelling executes
 * directly via server action without an extra AI turn.
 */
export function PendingActionCard({
  locale,
  pendingAction,
  onResolved,
}: PendingActionCardProps): React.JSX.Element {
  const copy = agentMessages[locale];
  const { chat } = copy;
  const [busyDecision, setBusyDecision] = useState<PendingDecision | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const actionLabel = getActionLabel(locale, pendingAction.actionName);
  const inputEntries = Object.entries(pendingAction.input);
  const isBusy = busyDecision !== null;

  const handleDecision = async (decision: PendingDecision) => {
    if (isBusy) {
      return;
    }

    setBusyDecision(decision);
    setErrorMessage(null);
    try {
      const result = await resolvePendingActionAction({
        pendingActionId: pendingAction.id,
        decision,
      });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      onResolved(result.data, result.message);
    } catch {
      setErrorMessage(copy.errors.unexpected);
    } finally {
      setBusyDecision(null);
    }
  };

  return (
    <section
      aria-label={chat.confirmationTitle}
      className="flex w-full flex-col gap-3 rounded-[18px] bg-piece p-5"
    >
      <PanelHeading title={chat.confirmationTitle} description={chat.confirmationDescription}>
        <StatusBadge tone="warning" variant="pill" label={actionLabel} />
      </PanelHeading>

      <DetailsBlock title={inputEntries.length > 0 ? chat.confirmationDetailsLabel : undefined}>
        <DetailsField label={chat.confirmationActionLabel}>
          <span className="text-xs text-foreground">{actionLabel}</span>
        </DetailsField>
        {inputEntries.map(([key, value]) => (
          <DetailsField key={key} label={key}>
            <span className="font-mono text-xs break-all text-foreground">
              {formatInputValue(value)}
            </span>
          </DetailsField>
        ))}
      </DetailsBlock>

      {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isBusy}
          onClick={() => {
            void handleDecision('cancel');
          }}
        >
          {busyDecision === 'cancel' ? (
            <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
          ) : null}
          {busyDecision === 'cancel' ? chat.cancellingButton : chat.cancelActionButton}
        </Button>

        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={isBusy}
          onClick={() => {
            void handleDecision('confirm');
          }}
        >
          {busyDecision === 'confirm' ? (
            <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
          ) : null}
          {busyDecision === 'confirm' ? chat.confirmingButton : chat.confirmButton}
        </Button>
      </div>
    </section>
  );
}
