'use client';

import type * as React from 'react';
import { useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import { resolvePendingActionAction } from '../../actions/pending-actions';
import type {
  PendingActionSummary,
  ResolvedPendingActionData,
} from '../../actions/pending-actions';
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
 * Renders an inline confirmation card for a sensitive or state-changing action requested
 * by the assistant. Confirming or cancelling executes directly via server action without
 * an extra AI turn.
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
      className="flex w-full flex-col gap-3 rounded-[16px] bg-warning/10 p-4"
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-sm font-medium text-foreground">{chat.confirmationTitle}</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {chat.confirmationDescription}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-xl bg-piece/80 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            {chat.confirmationActionLabel}
          </span>
          <code className="rounded-lg bg-warning/12 px-2 py-0.5 font-mono text-xs text-foreground">
            {pendingAction.actionName}
          </code>
        </div>

        {inputEntries.length > 0 ? (
          <div className="flex flex-col gap-1.5 pt-1">
            <span className="text-xs font-medium text-muted-foreground">
              {chat.confirmationDetailsLabel}
            </span>
            <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {inputEntries.map(([key, value]) => (
                <div
                  key={key}
                  className="flex flex-col gap-0.5 rounded-lg bg-background/60 px-2.5 py-1.5"
                >
                  <dt className="text-[11px] font-medium text-muted-foreground">{key}</dt>
                  <dd className="font-mono text-xs break-all text-foreground">
                    {formatInputValue(value)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </div>

      {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

      <div className="flex flex-wrap items-center gap-2">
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

        <Button
          type="button"
          variant="piece"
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
      </div>
    </section>
  );
}
