'use client';

import { ChartLegend, LazyTimeSeriesChart } from '@/components/charts/lazy';
import { getFormatters } from '@/components/formatters';
import { PanelHeading } from '@/components/panel-heading';
import type { Locale } from '@/lib/i18n/locale';
import type { AgentMessages } from '../../../messages';
import type { GoalKey, PerformanceResponse } from '../../../performance/types';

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
  const data = response.daily.flatMap((day) => {
    const value = readDayValue(day, key);
    const time = Date.parse(`${day.day}T00:00:00.000Z`);
    if (value === null || !Number.isFinite(value) || !Number.isFinite(time)) {
      return [];
    }
    const point: [number, number] = [time, value];
    return [point];
  });
  const target = targetValue(key);
  let unit: 'currency' | 'percent' | 'seconds' = 'seconds';
  if (key === 'costPerQuestion') {
    unit = 'currency';
  } else if (key === 'unanswered' || key === 'dislikes' || key === 'costSavings') {
    unit = 'percent';
  }
  const formatValue = (value: number) => {
    if (unit === 'seconds') {
      const number = getFormatters(locale).number(value, 'decimal');
      return `${number} ${copy.units.seconds}`;
    }
    if (unit === 'percent') {
      return new Intl.NumberFormat(locale === 'es' ? 'es-MX' : 'en-US', {
        maximumFractionDigits: 1,
        style: 'percent',
      }).format(value);
    }
    return new Intl.NumberFormat(locale === 'es' ? 'es-MX' : 'en-US', {
      currency: 'USD',
      maximumFractionDigits: 2,
      style: 'currency',
    }).format(value);
  };

  return (
    <section className="space-y-3" data-performance-chart>
      <PanelHeading title={title} description={copy.goal[key].chart} />
      <div className="min-h-[280px] rounded-xl bg-piece px-3 py-4">
        {data.length === 0 ? (
          <p className="grid min-h-[240px] place-items-center text-sm text-muted-foreground">
            {copy.chart.empty}
          </p>
        ) : (
          <>
            <ChartLegend
              items={[
                { name: title, color: 'primary' },
                ...(target === null ? [] : [{ name: copy.goal.target[key], color: 'success' }]),
              ]}
            />
            <LazyTimeSeriesChart
              ariaLabel={copy.goal[key].chart}
              className="h-[240px]"
              height={240}
              referenceLines={target === null ? [] : [{ value: target, label: copy.chart.target }]}
              series={[
                {
                  name: title,
                  data,
                  type: key === 'costPerQuestion' ? 'bar' : 'line',
                },
              ]}
              smooth={key !== 'costPerQuestion'}
              variant={key === 'costPerQuestion' ? 'bar' : 'area'}
              valueBands={bandsFor(key)}
              valueFormatter={formatValue}
            />
          </>
        )}
      </div>
    </section>
  );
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
): { good: number; poor: number; higherIsBetter: boolean } | undefined {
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
  };
}
