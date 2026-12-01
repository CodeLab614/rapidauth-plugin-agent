import { expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { agentMessages } from '../../../messages';
import { PERFORMANCE_RESPONSE_FIXTURE } from '../../../testing/performance-response';
import type { GoalKey, PerformanceResponse } from '../../../performance/types';
import type { TimePoint } from '@/lib/charts/types';
import { findAll, mountComponent } from '../../../testing/react-hook-runtime';
import { PerformanceChart } from './performance-chart';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal()),
  ...(await import('../../../testing/react-hook-runtime')).reactMock,
}));
vi.mock('@/components/charts/lazy', () => ({
  ChartLegend: 'chart-legend',
  LazyTimeSeriesChart: 'time-chart',
}));
vi.mock('@/components/dashboard/monitor/subcomponents/chart-section', () => ({
  ChartSection: 'chart-section',
}));

// Props passed to the host time-series chart.
interface ChartProps {
  series: { name: string; data: TimePoint[]; color?: string }[];
  variant: 'line' | 'bar';
  smooth: boolean;
  fitAxis: boolean;
  valueBands?: { good: number; poor: number; timestamps: number[]; higherIsBetter?: boolean };
  referenceLines?: { value: number; label: string }[];
  valueFormatter: (value: number) => string;
  axisFormatter: (value: number) => string;
  granularity: string;
  timeZone: string;
  ariaLabel: string;
}

it('aligns numeric daily points with band timestamps and the target line', () => {
  const props = renderChart('waitTime');
  const timestamps = [
    Date.parse('2026-11-29T00:00:00.000Z'),
    Date.parse('2026-11-30T00:00:00.000Z'),
  ];

  expect(props.series).toEqual([
    {
      name: agentMessages.es.performance.goal.waitTime.title,
      data: [
        [timestamps[0], 5.8],
        [timestamps[1], 4.6],
      ],
      color: 'data-violet',
    },
  ]);
  expect(props.series[0].data).toHaveLength(2);
  expect(
    props.series[0].data.every(
      ([time]) => typeof time === 'number' && timestamps.indexOf(time) !== -1,
    ),
  ).toBe(true);
  expect(props).toMatchObject({
    variant: 'line',
    smooth: true,
    fitAxis: true,
    valueBands: {
      good: 2,
      poor: 5,
      timestamps,
    },
    referenceLines: [{ value: 2, label: 'Meta: 2 s' }],
    granularity: 'day',
    timeZone: 'UTC',
  });
  expect(props.valueFormatter(5.2)).toBe('5,2 s');
  expect(props.axisFormatter(0)).toBe('0 s');
});

it('keeps unavailable daily percentiles as gaps while retaining each date in the bands', () => {
  const response = {
    ...PERFORMANCE_RESPONSE_FIXTURE,
    daily: [
      { ...PERFORMANCE_RESPONSE_FIXTURE.daily[0], waitTimeP95Ms: null },
      PERFORMANCE_RESPONSE_FIXTURE.daily[1],
    ],
  } satisfies PerformanceResponse;
  const props = renderChart('waitTime', 'en', response);

  expect(props.series[0].data).toEqual([[Date.parse('2026-11-30T00:00:00.000Z'), 4.6]]);
  expect(props.valueBands?.timestamps).toEqual([
    Date.parse('2026-11-29T00:00:00.000Z'),
    Date.parse('2026-11-30T00:00:00.000Z'),
  ]);
});

it('uses total response time thresholds and keeps unavailable values out of the series', () => {
  const response = {
    ...PERFORMANCE_RESPONSE_FIXTURE,
    daily: [
      { ...PERFORMANCE_RESPONSE_FIXTURE.daily[0], totalTimeP95Ms: null },
      PERFORMANCE_RESPONSE_FIXTURE.daily[1],
    ],
  } satisfies PerformanceResponse;
  const props = renderChart('totalTime', 'en', response);

  expect(props.series[0].data).toEqual([[Date.parse('2026-11-30T00:00:00.000Z'), 11]]);
  expect(props.valueBands).toMatchObject({ good: 10, poor: 20 });
  expect(props.referenceLines).toEqual([{ value: 10, label: 'Goal: 10 s' }]);
});

it('uses bars without goal bands or reference lines for average daily cost', () => {
  const props = renderChart('costPerQuestion', 'en');

  expect(props.variant).toBe('bar');
  expect(props.series[0].data).toEqual([
    [Date.parse('2026-11-29T00:00:00.000Z'), 0.19],
    [Date.parse('2026-11-30T00:00:00.000Z'), 0.19],
  ]);
  expect(props.series[0].data).toHaveLength(2);
  expect(props.series[0].data.every(([time]) => Number.isInteger(time))).toBe(true);
  expect(props.valueBands).toBeUndefined();
  expect(props.referenceLines).toEqual([]);
  expect(props.valueFormatter(0.25)).toBe('$0.25');
  expect(props.axisFormatter(0.25)).toBe('$0.25');
});

it('keeps percentage goals as fractions and formats them as percentages', () => {
  const props = renderChart('unanswered', 'en');

  expect(props.valueBands).toMatchObject({ good: 0.02, poor: 0.05 });
  expect(props.referenceLines).toEqual([{ value: 0.02, label: 'Goal: 2%' }]);
  expect(props.valueFormatter(0.25)).toBe('25%');
  expect(props.axisFormatter(0.25)).toBe('25%');
});

it('plots dislike rates when feedback votes are present', () => {
  const props = renderChart('dislikes', 'en');

  expect(props.series[0].data.map(([, value]) => value)).toEqual([1 / 3, 1 / 2]);
  expect(props.valueBands).toMatchObject({ good: 0.1, poor: 0.25 });
});

it('plots cost savings when cached input is reported', () => {
  const props = renderChart('costSavings', 'en');

  expect(props.series[0].data.map(([, value]) => value)).toEqual([1 / 3, 1 / 3]);
  expect(props.valueBands).toMatchObject({ good: 0.5, poor: 0.5, higherIsBetter: true });
});

it('formats every dictation axis tick in milliseconds when the scale stays below one second', () => {
  const props = renderChart('dictation', 'en');

  expect(props.axisFormatter(0)).toBe('0 ms');
  expect(props.axisFormatter(0.4)).toBe('400 ms');
});

it('keeps a single-day chart readable with its formatted date and value', () => {
  const response = {
    ...PERFORMANCE_RESPONSE_FIXTURE,
    daily: [PERFORMANCE_RESPONSE_FIXTURE.daily[0]],
  };
  const { current } = mountComponent(PerformanceChart, {
    locale: 'en',
    messages: agentMessages.en,
    response,
    selected: 'waitTime',
  });
  const props = readProps(current);

  expect(props.series[0].data).toEqual([[Date.parse('2026-11-29T00:00:00.000Z'), 5.8]]);
  expect(JSON.stringify(current)).toContain('5.8 s');
  expect(JSON.stringify(current)).toContain('Nov 29, 2026');
});

it('shows an empty state when the selected values or days are unavailable', () => {
  const unavailable = {
    ...PERFORMANCE_RESPONSE_FIXTURE.daily[0],
    day: 'not-a-date',
    turns: 0,
    feedbackCount: 0,
    inputTokens: 0,
    cachedInputTokens: null,
    waitTimeP95Ms: Number.NaN,
  };
  const response = {
    ...PERFORMANCE_RESPONSE_FIXTURE,
    daily: [unavailable],
  } satisfies PerformanceResponse;
  const empty = mountComponent(PerformanceChart, {
    locale: 'en',
    messages: agentMessages.en,
    response,
    selected: 'waitTime',
  });
  expect(findAll(empty.current, 'time-chart')).toHaveLength(0);
  expect(JSON.stringify(empty.current)).toContain(agentMessages.en.performance.chart.empty);

  for (const key of [
    'unanswered',
    'dislikes',
    'failedChanges',
    'costSavings',
    'costPerQuestion',
  ] as const) {
    const result = mountComponent(PerformanceChart, {
      locale: 'en',
      messages: agentMessages.en,
      response,
      selected: key,
    });
    expect(findAll(result.current, 'time-chart')).toHaveLength(0);
  }
});

it('omits ratings that lack votes, dictation samples or cached input', () => {
  const day = {
    ...PERFORMANCE_RESPONSE_FIXTURE.daily[0],
    feedbackCount: 0,
    dictationPartialP95Ms: null,
    inputTokens: 10,
    cachedInputTokens: null,
  };
  const response = { ...PERFORMANCE_RESPONSE_FIXTURE, daily: [day] } satisfies PerformanceResponse;

  for (const selected of ['dislikes', 'dictation', 'costSavings'] as const) {
    const { current } = mountComponent(PerformanceChart, {
      locale: 'en',
      messages: agentMessages.en,
      response,
      selected,
    });
    expect(findAll(current, 'time-chart')).toHaveLength(0);
    expect(JSON.stringify(current)).toContain(agentMessages.en.performance.chart.empty);
  }
});

/** Renders a selected chart and returns the props passed to the shared chart. */
function renderChart(
  selected: GoalKey,
  locale: 'en' | 'es' = 'es',
  response: PerformanceResponse = PERFORMANCE_RESPONSE_FIXTURE,
): ChartProps {
  const { current } = mountComponent(PerformanceChart, {
    locale,
    messages: agentMessages[locale],
    response,
    selected,
  });
  return readProps(current);
}

/** Reads the props supplied to the shared time-series chart. */
function readProps(current: ReactElement): ChartProps {
  const chart = findAll(current, 'time-chart')[0];
  const props = chart?.props as ChartProps | undefined;
  if (!props) {
    throw new Error('Expected a time-series chart');
  }
  return props;
}
