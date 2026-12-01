'use client';

import type * as React from 'react';
import { Badge } from '@/components/ui/badge';
import type { Locale } from '@/lib/i18n/locale';
import type { AgentMessages } from '../../../messages';
import type { GoalResult } from '../../../performance/types';
import { formatMetricValue } from '../helpers/performance-formatters';

// Labels and descriptions for each selectable goal.
// Localized strings shown in one goal card.
export interface GoalLabels {
  title: string;
  description: string;
  target: string;
  status: Record<GoalResult['status'], string>;
}

// Props of the selectable performance goal band.
export interface PerformanceGoalTabsProps {
  locale: Locale;
  messages: AgentMessages['performance'];
  goals: GoalResult[];
  labels: Record<GoalResult['key'], GoalLabels>;
  selected: GoalResult['key'];
  onSelect: (key: GoalResult['key']) => void;
  deltas: Partial<Record<GoalResult['key'], { value: number; better: boolean }>>;
  formatDelta: (value: number) => string;
}

// Status colors used alongside visible state labels.
const STATUS_CLASSES: Record<GoalResult['status'], string> = {
  good: 'bg-success',
  improve: 'bg-warning',
  bad: 'bg-destructive',
  insufficient: 'bg-muted-foreground',
  informative: 'bg-muted-foreground',
};

/** Displays the metrics as selectable cards ordered by their evaluated state. */
export function PerformanceGoalTabs({
  locale,
  messages,
  goals,
  labels,
  selected,
  onSelect,
  deltas,
  formatDelta,
}: PerformanceGoalTabsProps): React.JSX.Element {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1 rounded-[16px] bg-piece p-2 sm:grid-cols-2 xl:grid-cols-4">
      {goals.map((goal) => {
        const copy = labels[goal.key];
        const delta = deltas[goal.key];
        return (
          <button
            aria-pressed={selected === goal.key}
            className={`min-w-0 rounded-[12px] p-3 text-left transition-colors ${selected === goal.key ? 'bg-segmented-active' : 'hover:bg-segmented-active/60'}`}
            key={goal.key}
            onClick={() => onSelect(goal.key)}
            type="button"
          >
            <span className="block truncate text-sm text-foreground">{copy.title}</span>
            <span className="mt-1 block min-h-8 text-xs leading-4 text-muted-foreground">
              {copy.description}
            </span>
            <span className="my-2 flex items-center gap-2 text-xl font-medium tabular-nums">
              {formatMetricValue(goal.key, goal.value, locale, messages)}
              {delta ? (
                <Badge
                  className={
                    delta.better
                      ? 'bg-success/15 text-success'
                      : 'bg-destructive/15 text-destructive'
                  }
                  variant="secondary"
                >
                  {formatDelta(delta.value)}
                </Badge>
              ) : null}
            </span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${STATUS_CLASSES[goal.status]}`}
              />
              {copy.status[goal.status]}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">{copy.target}</span>
          </button>
        );
      })}
    </div>
  );
}
