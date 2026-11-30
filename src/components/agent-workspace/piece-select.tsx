'use client';

import type * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { FILTER_PIECE_CLASS, FILTER_PIECE_NAME_CLASS } from '@/components/filters';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

// One choice offered by a piece select.
export interface PieceSelectOption {
  value: string;
  label: string;
}

// Props of a single-choice selector drawn as a RapidAuth filter piece.
export interface PieceSelectProps {
  label: string;
  value: string;
  options: readonly PieceSelectOption[];
  placeholder: string;
  disabled?: boolean;
  icon?: React.ReactNode;
  onValueChange: (value: string) => void;
}

/**
 * Single-choice selector built from RapidAuth's own pieces: the trigger is the
 * list filter piece (`FILTER_PIECE_CLASS`, muted name, value and chevron) and
 * the menu is the radio menu the language selector uses (`bg-flyout`, rounded
 * items, a check on the current option).
 */
export function PieceSelect({
  label,
  value,
  options,
  placeholder,
  disabled = false,
  icon,
  onValueChange,
}: PieceSelectProps): React.JSX.Element {
  const selected = options.find((option) => option.value === value);

  return (
    <div data-slot="piece-select" className={cn(FILTER_PIECE_CLASS, disabled && 'opacity-50')}>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild disabled={disabled}>
          <button
            type="button"
            aria-label={label}
            className="inline-flex h-full cursor-pointer items-center gap-2 rounded-xl px-3 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-data-violet/45 disabled:cursor-not-allowed"
          >
            {icon ? (
              <span aria-hidden="true" className="inline-flex text-muted-foreground [&_svg]:size-4">
                {icon}
              </span>
            ) : null}
            <span className={cn(FILTER_PIECE_NAME_CLASS, 'hidden sm:inline')}>{label}</span>
            <span className="max-w-48 truncate text-foreground">
              {selected?.label ?? placeholder}
            </span>
            <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          sideOffset={6}
          className="max-h-80 min-w-48 bg-flyout shadow-none motion-reduce:animate-none!"
        >
          <DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
            {options.map((option) => (
              <DropdownMenuRadioItem
                key={option.value}
                value={option.value}
                className="rounded-[9px] py-2 pr-8 pl-2.5 focus:bg-flyout-accent"
              >
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
