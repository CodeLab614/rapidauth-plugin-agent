'use client';

import type * as React from 'react';
import { Brain } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Locale } from '@/lib/i18n/locale';
import { REASONING_EFFORTS } from '../../gateway/contract';
import type { AgentProvider, ProviderModel, ReasoningEffort } from '../../gateway/contract';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';

// Shared borderless compact select trigger matching RapidAuth's bg-piece controls.
const CHAT_SELECT_TRIGGER_CLASS =
  'h-9 rounded-xl border-0 bg-piece px-3 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[var(--data-violet)]/45';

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
 * in the chat header bar using RapidAuth's borderless bg-piece surfaces.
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
      <Select
        value={activeProvider}
        onValueChange={(value) => onProviderChange(value as AgentProvider)}
        disabled={disabled}
      >
        <SelectTrigger
          aria-label={copy.chat.providerLabel}
          className={`${CHAT_SELECT_TRIGGER_CLASS} min-w-[125px]`}
        >
          <SelectValue placeholder={copy.chat.providerLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {keys.map((item) => (
              <SelectItem key={item.id} value={item.provider}>
                {copy.providers[item.provider]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>

      <Select
        value={activeModel}
        onValueChange={onModelChange}
        disabled={disabled || models.length === 0}
      >
        <SelectTrigger
          aria-label={copy.chat.modelLabel}
          className={`${CHAT_SELECT_TRIGGER_CLASS} min-w-[175px] max-w-[230px]`}
        >
          <SelectValue
            placeholder={isLoadingModels ? copy.chat.loadingModels : copy.chat.modelLabel}
          />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {models.map((model) => (
              <SelectItem key={model.id} value={model.id}>
                {model.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>

      <Select
        value={reasoningEffort}
        onValueChange={(value) => onReasoningChange(value as ReasoningEffort)}
        disabled={disabled}
      >
        <SelectTrigger
          aria-label={copy.chat.reasoningLabel}
          className={`${CHAT_SELECT_TRIGGER_CLASS} min-w-[125px]`}
        >
          <Brain
            aria-hidden="true"
            strokeWidth={1.5}
            className="mr-1.5 size-3.5 shrink-0 text-muted-foreground"
          />
          <SelectValue placeholder={copy.chat.reasoningLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {REASONING_EFFORTS.map((level) => (
              <SelectItem key={level} value={level}>
                {copy.chat.reasoningOptions[level]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}
