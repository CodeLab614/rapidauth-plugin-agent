'use client';

import type * as React from 'react';
import { useState } from 'react';
import { KeyRound, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { StatusBadge } from '@/components/status-badge';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import type { Locale } from '@/lib/i18n/locale';
import { deleteProviderKeyAction } from '../actions/provider-keys';
import type { ProviderKeySummary } from '../keys/read-provider-keys';
import { agentMessages } from '../messages';

// Props accepted by the saved provider keys management panel.
export interface SavedProviderKeysPanelProps {
  locale: Locale;
  keys: ProviderKeySummary[];
  onChanged: () => void;
}

/**
 * Displays the user's connected AI provider keys with connection status badges
 * and confirmed key removal. Model selection happens live inside the chat.
 */
export function SavedProviderKeysPanel({
  locale,
  keys,
  onChanged,
}: SavedProviderKeysPanelProps): React.JSX.Element {
  const copy = agentMessages[locale];
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<ProviderKeySummary | null>(null);

  const handleConfirmRemove = async () => {
    if (!pendingRemove) {
      return;
    }

    setErrorMessage(null);
    try {
      const result = await deleteProviderKeyAction({ provider: pendingRemove.provider });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      toast.success(result.message);
      onChanged();
    } catch {
      setErrorMessage(copy.errors.unexpected);
    }
  };

  const removeDialogTitle = pendingRemove
    ? copy.saved.confirmRemove.title.replace('{provider}', copy.providers[pendingRemove.provider])
    : '';
  const removeDialogDescription = pendingRemove
    ? copy.saved.confirmRemove.description.replace('{last4}', pendingRemove.last4)
    : '';

  return (
    <Panel className="flex flex-col gap-4">
      <PanelHeading title={copy.saved.title} description={copy.saved.description} />

      {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

      {keys.length === 0 ? (
        <Empty className="rounded-xl bg-piece p-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <KeyRound aria-hidden="true" strokeWidth={1.5} className="size-5" />
            </EmptyMedia>
            <EmptyTitle>{copy.saved.emptyTitle}</EmptyTitle>
            <EmptyDescription>{copy.saved.emptyDescription}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {keys.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-piece px-4 py-3.5"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="text-sm font-medium">{copy.providers[item.provider]}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {copy.saved.maskedPrefix}
                  {item.last4}
                </span>
                {item.keyMismatch ? (
                  <StatusBadge tone="error" variant="pill" label={copy.saved.keyMismatchBadge} />
                ) : (
                  <StatusBadge tone="success" variant="pill" label={copy.saved.connectedBadge} />
                )}
              </div>

              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  setErrorMessage(null);
                  setPendingRemove(item);
                }}
              >
                <Trash2 aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
                {copy.saved.removeButton}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingRemove !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPendingRemove(null);
          }
        }}
        tone="danger"
        icon={Trash2}
        title={removeDialogTitle}
        description={removeDialogDescription}
        confirmLabel={copy.saved.confirmRemove.confirm}
        cancelLabel={copy.saved.confirmRemove.cancel}
        loadingLabel={copy.saved.confirmRemove.loading}
        onConfirm={handleConfirmRemove}
      />
    </Panel>
  );
}
