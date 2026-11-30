'use client';

import type * as React from 'react';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Segmented, SegmentedItem } from '@/components/segmented';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Locale } from '@/lib/i18n/locale';
import { sortProviderModels } from '../../chat/sort-provider-models';
import { REASONING_EFFORTS } from '../../gateway/contract';
import type { AgentProvider, ProviderModel, ReasoningEffort } from '../../gateway/contract';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import { agentMessages } from '../../messages';

// Props of the single model and reasoning picker in the composer.
export interface ModelPickerProps {
  locale: Locale;
  keys: ProviderKeySummary[];
  modelsByProvider: Partial<Record<AgentProvider, ProviderModel[]>>;
  isLoading: boolean;
  provider: AgentProvider | '';
  model: string;
  reasoningEffort: ReasoningEffort;
  disabled: boolean;
  onModelChange: (provider: AgentProvider, modelId: string) => void;
  onReasoningChange: (effort: ReasoningEffort) => void;
}

/**
 * One picker for model and reasoning, like the model menu of the coding CLIs:
 * the composer shows the chosen model and effort, and the panel (Popover +
 * Command, the pieces of RapidAuth's ⌘K palette) searches every connected
 * provider's models in the CLI order, marks the chosen one and ends with the
 * reasoning effort as a RapidAuth Segmented.
 */
export function ModelPicker({
  locale,
  keys,
  modelsByProvider,
  isLoading,
  provider,
  model,
  reasoningEffort,
  disabled,
  onModelChange,
  onReasoningChange,
}: ModelPickerProps): React.JSX.Element | null {
  const [open, setOpen] = useState(false);
  if (keys.length === 0) {
    return null;
  }

  const copy = agentMessages[locale];
  const picker = copy.chat.modelPicker;
  const showProviderHeadings = keys.length > 1;
  const selectedName =
    (provider ? modelsByProvider[provider]?.find((item) => item.id === model)?.name : undefined) ??
    (isLoading ? picker.loading : model);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          aria-label={picker.triggerLabel}
          className="max-w-72 min-w-0 text-muted-foreground"
        >
          <span className="truncate text-foreground">{selectedName}</span>
          <span className="shrink-0">{copy.chat.reasoningOptions[reasoningEffort]}</span>
          <ChevronDown data-icon="inline-end" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        sideOffset={8}
        className="w-[min(380px,calc(100vw-24px))] gap-0 rounded-[18px] bg-flyout p-1.5 shadow-none ring-0"
      >
        <Command className="bg-transparent">
          <CommandInput placeholder={picker.searchPlaceholder} />
          <CommandList className="max-h-80">
            <CommandEmpty>{picker.empty}</CommandEmpty>
            {keys.map((key) => (
              <CommandGroup
                key={key.provider}
                heading={showProviderHeadings ? copy.providers[key.provider] : undefined}
              >
                {sortProviderModels(key.provider, modelsByProvider[key.provider] ?? []).map(
                  (item) => {
                    const description = item.family
                      ? picker.descriptions[item.latest ? item.family : 'previous']
                      : null;
                    return (
                      <CommandItem
                        key={`${key.provider}:${item.id}`}
                        value={`${key.provider}:${item.id}`}
                        keywords={[item.name, copy.providers[key.provider]]}
                        data-checked={key.provider === provider && item.id === model}
                        className="items-start rounded-[12px] px-3 py-2 data-[selected=true]:bg-flyout-accent"
                        onSelect={() => {
                          onModelChange(key.provider, item.id);
                          setOpen(false);
                        }}
                      >
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm text-foreground">{item.name}</span>
                          {description ? (
                            <span className="truncate text-xs text-muted-foreground">
                              {description}
                            </span>
                          ) : null}
                        </span>
                      </CommandItem>
                    );
                  },
                )}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
        <div className="mt-1.5 flex items-center justify-between gap-3 rounded-[12px] bg-flyout-accent px-3 py-2">
          <span className="text-sm text-muted-foreground">{picker.effortLabel}</span>
          <Segmented
            display="full"
            aria-label={picker.effortLabel}
            value={reasoningEffort}
            onValueChange={(value) => onReasoningChange(value as ReasoningEffort)}
          >
            {REASONING_EFFORTS.map((level) => (
              <SegmentedItem key={level} value={level}>
                {copy.chat.reasoningOptions[level]}
              </SegmentedItem>
            ))}
          </Segmented>
        </div>
      </PopoverContent>
    </Popover>
  );
}
