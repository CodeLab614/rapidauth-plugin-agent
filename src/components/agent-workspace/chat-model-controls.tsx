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
import { cn } from '@/lib/utils';
import { REASONING_EFFORTS } from '../../gateway/contract';
import type { AgentProvider, ProviderModel, ReasoningEffort } from '../../gateway/contract';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';

// Select trigger shaped like RapidAuth's list filter pieces: white, 40px tall, rounded, no border.
const CHAT_SELECT_TRIGGER_CLASS =
  'h-10 gap-2 rounded-xl border-0 bg-piece px-3 text-sm shadow-none focus-visible:ring-2 focus-visible:ring-data-violet/45 data-[size=default]:h-10 dark:bg-piece dark:hover:bg-piece/80';

// Muted name shown before each selected value, like an applied filter's name; hidden on phones so the pieces fit one row.
const CHAT_SELECT_NAME_CLASS = 'hidden text-muted-foreground sm:inline';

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
 * as RapidAuth filter pieces: a muted name followed by the selected value.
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
        <SelectTrigger aria-label={copy.chat.providerLabel} className={CHAT_SELECT_TRIGGER_CLASS}>
          <span className={CHAT_SELECT_NAME_CLASS}>{copy.chat.providerLabel}</span>
          <SelectValue placeholder={copy.chat.providerLabel} />
        </SelectTrigger>
        <SelectContent className="bg-piece">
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
          className={cn(CHAT_SELECT_TRIGGER_CLASS, 'max-w-72')}
        >
          <span className={CHAT_SELECT_NAME_CLASS}>{copy.chat.modelLabel}</span>
          <SelectValue
            placeholder={isLoadingModels ? copy.chat.loadingModels : copy.chat.modelLabel}
          />
        </SelectTrigger>
        <SelectContent className="bg-piece">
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
        <SelectTrigger aria-label={copy.chat.reasoningLabel} className={CHAT_SELECT_TRIGGER_CLASS}>
          <Brain aria-hidden="true" strokeWidth={1.5} className="text-muted-foreground" />
          <span className={CHAT_SELECT_NAME_CLASS}>{copy.chat.reasoningLabel}</span>
          <SelectValue placeholder={copy.chat.reasoningLabel} />
        </SelectTrigger>
        <SelectContent className="bg-piece">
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
