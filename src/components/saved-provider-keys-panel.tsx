'use client';

import type * as React from 'react';
import { useState } from 'react';
import { KeyRound, Loader2, SlidersHorizontal, Trash2 } from 'lucide-react';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Locale } from '@/lib/i18n/locale';
import {
  deleteProviderKeyAction,
  listSavedProviderModelsAction,
  updateProviderModelAction,
} from '../actions/provider-keys';
import type { AgentProvider, ProviderModel } from '../gateway/contract';
import type { ProviderKeySummary } from '../keys/read-provider-keys';
import { agentMessages } from '../messages';

// Inline model selector matching RapidAuth's 42 px borderless control surface.
const INLINE_SELECT_TRIGGER_CLASS =
  'h-[42px] w-full rounded-xl border-0 bg-sidebar px-3 text-sm shadow-none focus-visible:ring-2 focus-visible:ring-[var(--data-violet)]/45';

// Props accepted by the saved provider keys management panel.
export interface SavedProviderKeysPanelProps {
  locale: Locale;
  gatewayReady: boolean;
  keys: ProviderKeySummary[];
  onChanged: () => void;
}

/**
 * Displays the user's connected AI provider keys with inline default-model
 * editing and confirmed key removal.
 */
export function SavedProviderKeysPanel({
  locale,
  gatewayReady,
  keys,
  onChanged,
}: SavedProviderKeysPanelProps): React.JSX.Element {
  const copy = agentMessages[locale];
  const [editingProvider, setEditingProvider] = useState<AgentProvider | null>(null);
  const [loadingProvider, setLoadingProvider] = useState<AgentProvider | null>(null);
  const [savingProvider, setSavingProvider] = useState<AgentProvider | null>(null);
  const [availableModels, setAvailableModels] = useState<ProviderModel[]>([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<ProviderKeySummary | null>(null);

  const handleStartEdit = async (item: ProviderKeySummary) => {
    if (!gatewayReady || loadingProvider !== null || savingProvider !== null) {
      return;
    }

    setErrorMessage(null);
    setLoadingProvider(item.provider);
    try {
      const result = await listSavedProviderModelsAction({
        provider: item.provider,
      });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      const hasCurrent = result.data.models.some((model) => model.id === item.defaultModel);
      const initialModelId = hasCurrent ? item.defaultModel : (result.data.models[0]?.id ?? '');
      setAvailableModels(result.data.models);
      setSelectedModelId(initialModelId);
      setEditingProvider(item.provider);
    } catch {
      setErrorMessage(copy.errors.unexpected);
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleCancelEdit = () => {
    setEditingProvider(null);
    setAvailableModels([]);
    setSelectedModelId('');
    setErrorMessage(null);
  };

  const handleSaveModel = async (provider: AgentProvider) => {
    const chosen = availableModels.find((model) => model.id === selectedModelId);
    if (!chosen || savingProvider !== null) {
      return;
    }

    setErrorMessage(null);
    setSavingProvider(provider);
    try {
      const result = await updateProviderModelAction({
        provider,
        modelId: chosen.id,
        modelName: chosen.name,
      });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      setEditingProvider(null);
      setAvailableModels([]);
      setSelectedModelId('');
      toast.success(result.message);
      onChanged();
    } catch {
      setErrorMessage(copy.errors.unexpected);
    } finally {
      setSavingProvider(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!pendingRemove) {
      return;
    }

    setErrorMessage(null);
    try {
      const result = await deleteProviderKeyAction({
        provider: pendingRemove.provider,
      });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      if (editingProvider === pendingRemove.provider) {
        setEditingProvider(null);
        setAvailableModels([]);
        setSelectedModelId('');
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
          {keys.map((item) => {
            const isEditing = editingProvider === item.provider;
            const isLoading = loadingProvider === item.provider;
            const isSaving = savingProvider === item.provider;
            const isBusy = loadingProvider !== null || savingProvider !== null;
            const selectId = `agent-model-${item.provider}`;

            return (
              <li key={item.id} className="flex flex-col gap-3 rounded-xl bg-piece p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{copy.providers[item.provider]}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {copy.saved.maskedPrefix}
                        {item.last4}
                      </span>
                      {item.keyMismatch ? (
                        <StatusBadge
                          tone="error"
                          variant="pill"
                          label={copy.saved.keyMismatchBadge}
                        />
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {copy.saved.activeModelLabel}:{' '}
                      <span className="font-medium text-foreground">{item.defaultModelName}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={!gatewayReady || isBusy}
                      onClick={() => handleStartEdit(item)}
                    >
                      {isLoading ? (
                        <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                      ) : (
                        <SlidersHorizontal
                          aria-hidden="true"
                          strokeWidth={1.5}
                          className="size-3.5"
                        />
                      )}
                      {isLoading ? copy.saved.loadingModelsButton : copy.saved.changeModelButton}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => {
                        setErrorMessage(null);
                        setPendingRemove(item);
                      }}
                    >
                      <Trash2 aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
                      {copy.saved.removeButton}
                    </Button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="flex flex-col gap-3 rounded-xl bg-sidebar/70 p-3">
                    <div className="flex flex-col gap-[7px]">
                      <Label
                        htmlFor={selectId}
                        className="text-[13px] font-normal text-muted-foreground"
                      >
                        {copy.saved.modelSelectLabel}
                      </Label>
                      <Select
                        value={selectedModelId}
                        onValueChange={setSelectedModelId}
                        disabled={isSaving}
                      >
                        <SelectTrigger id={selectId} className={INLINE_SELECT_TRIGGER_CLASS}>
                          <SelectValue placeholder={copy.connect.modelPlaceholder} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {availableModels.map((model) => (
                              <SelectItem key={model.id} value={model.id}>
                                {model.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <Button
                        type="button"
                        variant="piece"
                        size="sm"
                        disabled={isSaving}
                        onClick={handleCancelEdit}
                      >
                        {copy.saved.cancelButton}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSaving || selectedModelId.length === 0}
                        onClick={() => handleSaveModel(item.provider)}
                      >
                        {isSaving ? (
                          <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                        ) : null}
                        {isSaving ? copy.saved.savingModelButton : copy.saved.saveModelButton}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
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
