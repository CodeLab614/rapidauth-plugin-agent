'use client';

import type * as React from 'react';
import { Brain } from 'lucide-react';
import type { Locale } from '@/lib/i18n/locale';
import { REASONING_EFFORTS } from '../../gateway/contract';
import type { AgentProvider, ProviderModel, ReasoningEffort } from '../../gateway/contract';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';
import { PieceSelect } from './piece-select';

// Props accepted by the chat toolbar's Provider, Model, and Reasoning selectors.
export interface ChatModelControlsProps {
  locale: Locale;
  keys: ProviderKeySummary[];
  activeProvider: AgentProvider | '';
  models: ProviderModel[];
  activeModel: string;
  isLoadingModels: boolean;
  reasoningEffort: ReasoningEffort;
  disabled: boolean;
  onProviderChange: (provider: AgentProvider) => void;
  onModelChange: (modelId: string) => void;
  onReasoningChange: (effort: ReasoningEffort) => void;
}

/**
 * Renders the three live chat selectors (Provider, Model, and Reasoning effort)
 * as RapidAuth filter pieces with the language selector's radio menu.
 */
export function ChatModelControls({
  locale,
  keys,
  activeProvider,
  models,
  activeModel,
  isLoadingModels,
  reasoningEffort,
  disabled,
  onProviderChange,
  onModelChange,
  onReasoningChange,
}: ChatModelControlsProps): React.JSX.Element | null {
  if (keys.length === 0) {
    return null;
  }

  const copy = agentMessages[locale];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <PieceSelect
        label={copy.chat.providerLabel}
        value={activeProvider}
        placeholder={copy.chat.providerLabel}
        disabled={disabled}
        options={keys.map((item) => ({
          value: item.provider,
          label: copy.providers[item.provider],
        }))}
        onValueChange={(value) => onProviderChange(value as AgentProvider)}
      />
      <PieceSelect
        label={copy.chat.modelLabel}
        value={activeModel}
        placeholder={isLoadingModels ? copy.chat.loadingModels : copy.chat.modelLabel}
        disabled={disabled || models.length === 0}
        options={models.map((model) => ({ value: model.id, label: model.name }))}
        onValueChange={onModelChange}
      />
      <PieceSelect
        label={copy.chat.reasoningLabel}
        value={reasoningEffort}
        placeholder={copy.chat.reasoningLabel}
        disabled={disabled}
        icon={<Brain strokeWidth={1.5} />}
        options={REASONING_EFFORTS.map((level) => ({
          value: level,
          label: copy.chat.reasoningOptions[level],
        }))}
        onValueChange={(value) => onReasoningChange(value as ReasoningEffort)}
      />
    </div>
  );
}
