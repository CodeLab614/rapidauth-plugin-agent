'use client';

import * as React from 'react';
import { ChartLegend, LazyTimeSeriesChart } from '@/components/charts/lazy';
import { getFormatters } from '@/components/formatters';
import { ChartSection } from '@/components/dashboard/monitor/subcomponents/chart-section';
import type { Locale } from '@/lib/i18n/locale';
import type { AgentMessages } from '../../../messages';
import type { GoalKey, PerformanceResponse } from '../../../performance/types';
import { formatMessage } from '../../../performance/format-message';
import { formatPerformanceMessageValues } from '../helpers/performance-message-values';

// Props of the selected daily metric chart.
export interface PerformanceChartProps {
  locale: Locale;
  messages: AgentMessages;
  response: Omit<PerformanceResponse, 'reviewTurns' | 'recentDislikeComments'>;
  selected: GoalKey;
}

/** Shows the selected measurement over time using the Monitor chart style. */
export function PerformanceChart({
  locale,
  messages,
  response,
  selected,
}: PerformanceChartProps): React.JSX.Element {
  const copy = messages.performance;
  const key = selected;
  const { title } = copy.goal[key];
  const timestamps = response.daily.flatMap((day) => {
    const time = Date.parse(`${day.day}T00:00:00.000Z`);
    return Number.isFinite(time) ? [time] : [];
  });
  const data: (readonly [number, number])[] = response.daily.flatMap((day) => {
    const value = readDayValue(day, key);
    const time = Date.parse(`${day.day}T00:00:00.000Z`);
    if (value === null || !Number.isFinite(value) || !Number.isFinite(time)) {
      return [];
    }
    const point = [time, value] as const;
    return [point];
  });
  const target = targetValue(key);
  const formatters = getFormatters(locale);
  const durationAxisMilliseconds = usesMillisecondsAxis(key, data, target);
  const formatValue = React.useCallback(
    (value: number) => {
      if (key === 'costPerQuestion') {
        return `${copy.units.costPrefix}${formatters.number(value, 'fixed2')}`;
      }
      if (['unanswered', 'failedChanges', 'dislikes', 'costSavings'].includes(key)) {
        return formatters.percent(value * 100, 'percentWhole');
      }
      return formatters.milliseconds(value * 1000);
    },
    [copy.units.costPrefix, formatters, key],
  );
  const legendItems = [
    { name: title, color: 'primary' as const },
    ...(bandsFor(key)
      ? [
          { name: copy.status.good, color: 'success' as const },
          { name: copy.status.improve, color: 'warning' as const },
          { name: copy.status.bad, color: 'destructive' as const },
        ]
      : []),
    ...(target === null
      ? []
      : [
          {
            name: `${copy.chart.target}: ${formatValue(target)}`,
            color: 'muted-foreground' as const,
            dashed: true,
          },
        ]),
  ];
  const timeZone = 'UTC';
  const ratingBands = bandsFor(key);
  const valueBands = ratingBands ? { ...ratingBands, timestamps } : undefined;
  const referenceLines =
    target === null
      ? []
      : [{ value: target, label: `${copy.chart.target}: ${formatValue(target)}` }];
  const formatAxisValue = (value: number) => {
    if (!isDurationGoal(key)) {
      return formatValue(value);
    }
    return durationAxisMilliseconds
      ? formatters.milliseconds(value * 1000)
      : `${formatters.number(value, 'decimal')} s`;
  };
  return (
    <div data-performance-chart>
      <ChartSection
        title={title}
        description={formatMessage(
          messages,
          `performance.goal.${key}.chart`,
          formatPerformanceMessageValues({ percentile: 95, total: 100 }, locale, copy),
        )}
        suspenseKey={key}
        actions={<ChartLegend items={legendItems} />}
      >
        <div className="min-h-[280px] rounded-xl bg-piece px-3 py-4">
          {data.length === 0 ? (
            <p className="grid min-h-[240px] place-items-center text-sm text-muted-foreground">
              {copy.chart.empty}
            </p>
          ) : (
            <>
              {data.length === 1 ? (
                <p className="mb-2 text-sm font-medium tabular-nums">
                  {formatters.date(new Date(data[0][0]), 'medium', { timeZone })} ·{' '}
                  {formatValue(data[0][1])}
                </p>
              ) : null}
              <LazyTimeSeriesChart
                series={[{ name: title, data, color: 'data-violet' }]}
                variant={key === 'costPerQuestion' ? 'bar' : 'line'}
                smooth
                fitAxis
                valueBands={valueBands}
                referenceLines={referenceLines}
                valueFormatter={formatValue}
                axisFormatter={formatAxisValue}
                granularity="day"
                timeZone={timeZone}
                ariaLabel={copy.goal[key].chart}
                className="h-[240px]"
                height={240}
              />
            </>
          )}
        </div>
      </ChartSection>
    </div>
  );
}

/** Chooses one duration unit for every value-axis tick. */
function usesMillisecondsAxis(
  key: GoalKey,
  points: readonly (readonly [number, number])[],
  target: number | null,
): boolean {
  if (!isDurationGoal(key)) {
    return false;
  }
  const poorThreshold = bandsFor(key)!.poor;
  const axisMaximum = Math.max(
    target as number,
    poorThreshold,
    ...points.map(([, value]) => value),
  );
  return axisMaximum < 1;
}

/** Identifies measurements expressed as elapsed time. */
function isDurationGoal(key: GoalKey): boolean {
  return key === 'waitTime' || key === 'totalTime' || key === 'dictation';
}

/** Reads one metric from a daily aggregate. */
function readDayValue(day: PerformanceResponse['daily'][number], key: GoalKey): number | null {
  if (key === 'waitTime') {
    return day.waitTimeP95Ms === null ? null : day.waitTimeP95Ms / 1000;
  }
  if (key === 'totalTime') {
    return day.totalTimeP95Ms === null ? null : day.totalTimeP95Ms / 1000;
  }
  if (key === 'unanswered') {
    return day.turns > 0 ? day.unansweredTurns / day.turns : null;
  }
  if (key === 'dislikes') {
    return day.feedbackCount > 0 ? day.dislikeCount / day.feedbackCount : null;
  }
  if (key === 'dictation') {
    return day.dictationPartialP95Ms === null ? null : day.dictationPartialP95Ms / 1000;
  }
  if (key === 'costSavings') {
    return day.inputTokens > 0 && day.cachedInputTokens !== null
      ? day.cachedInputTokens / day.inputTokens
      : null;
  }
  if (key === 'costPerQuestion') {
    return day.turns > 0 ? day.totalCost / day.turns : null;
  }
  return null;
}

/** Returns the goal threshold in the chart's unit. */
function targetValue(key: GoalKey): number | null {
  if (key === 'waitTime') {
    return 2;
  }
  if (key === 'totalTime') {
    return 10;
  }
  if (key === 'unanswered') {
    return 0.02;
  }
  if (key === 'dislikes') {
    return 0.1;
  }
  if (key === 'dictation') {
    return 0.3;
  }
  if (key === 'costSavings') {
    return 0.5;
  }
  return null;
}

/** Sets colored chart zones for goals that have clear quality thresholds. */
function bandsFor(
  key: GoalKey,
): { good: number; poor: number; higherIsBetter: boolean; showLabels: boolean } | undefined {
  const thresholds: Partial<Record<GoalKey, [number, number]>> = {
    waitTime: [2, 5],
    totalTime: [10, 20],
    unanswered: [0.02, 0.05],
    dislikes: [0.1, 0.25],
    dictation: [0.3, 0.8],
    costSavings: [0.5, 0.5],
  };
  const values = thresholds[key];
  if (!values) {
    return undefined;
  }
  return {
    good: values[0],
    poor: values[1],
    higherIsBetter: key === 'costSavings',
    showLabels: false,
  };
}
