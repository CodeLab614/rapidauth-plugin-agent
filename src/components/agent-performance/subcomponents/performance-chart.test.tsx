import { expect, it, vi } from 'vitest';
import type { ComponentProps, ReactElement } from 'react';
import { agentMessages } from '../../../messages';
import { PERFORMANCE_RESPONSE_FIXTURE } from '../../../testing/performance-response';
import type { LazyTimeSeriesChart } from '@/components/charts/lazy';
import { findAll, mountComponent } from '../../../testing/react-hook-runtime';
import type { GoalKey, PerformanceDay, PerformanceResponse } from '../../../performance/types';
import { PerformanceChart } from './performance-chart';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal()),
  ...(await import('../../../testing/react-hook-runtime')).reactMock,
}));
vi.mock('@/components/panel', () => ({ Panel: 'section' }));
vi.mock('@/components/panel-heading', () => ({ PanelHeading: 'header' }));
vi.mock('@/components/charts/lazy', () => ({
  ChartLegend: 'div',
  LazyTimeSeriesChart: 'div',
}));

it('builds the selected time chart with daily data, status zones, and its target', () => {
  const props: ComponentProps<typeof PerformanceChart> = {
    locale: 'es',
    messages: agentMessages.es,
    response: PERFORMANCE_RESPONSE_FIXTURE,
    selected: 'waitTime',
  };
  const { current } = mountComponent(PerformanceChart, props);
  const chart = findAll(current, 'div').find(
    (element) => (element as { props: Record<string, unknown> }).props.ariaLabel,
  ) as { props: ComponentProps<typeof LazyTimeSeriesChart> };
  const chartProps = chart.props;
  expect(chartProps).toMatchObject({
    valueBands: { good: 2, poor: 5, higherIsBetter: false },
    referenceLines: [{ value: 2, label: 'Meta' }],
    series: [
      {
        data: [
          [Date.parse('2026-11-29T00:00:00.000Z'), 5.8],
          [Date.parse('2026-11-30T00:00:00.000Z'), 4.6],
        ],
      },
    ],
  });
});

it('uses bars and average daily cost for cost per question', () => {
  const props: ComponentProps<typeof PerformanceChart> = {
    locale: 'en',
    messages: agentMessages.en,
    response: PERFORMANCE_RESPONSE_FIXTURE,
    selected: 'costPerQuestion',
  };
  const { current } = mountComponent(PerformanceChart, props);
  const chart = findAll(current, 'div').find(
    (element) => (element as { props: Record<string, unknown> }).props.ariaLabel,
  ) as { props: ComponentProps<typeof LazyTimeSeriesChart> };
  const chartProps = chart.props;
  expect(chartProps.series[0]).toMatchObject({
    type: 'bar',
    data: expect.any(Array),
  });
  expect(chartProps.referenceLines).toEqual([]);
});

it.each([
  ['waitTime', 'waitTimeP95Ms', 4.6],
  ['totalTime', 'totalTimeP95Ms', 11],
  ['dictation', 'dictationPartialP95Ms', 0.7],
] as const)(
  'leaves a gap when the daily %s percentile is unavailable',
  (selected, field, value) => {
    const missingDay = {
      ...PERFORMANCE_RESPONSE_FIXTURE.daily[0],
      day: '2026-11-29',
      [field]: null,
    } satisfies PerformanceDay;
    const response = {
      ...PERFORMANCE_RESPONSE_FIXTURE,
      daily: [missingDay, PERFORMANCE_RESPONSE_FIXTURE.daily[1]],
    } satisfies PerformanceResponse;
    const chart = renderChart(selected, 'en', response);
    expect(chart.series[0].data).toEqual([[Date.parse('2026-11-30T00:00:00.000Z'), value]]);
  },
);

it('includes the measured value with the full duration unit on chart labels', () => {
  const props: ComponentProps<typeof PerformanceChart> = {
    locale: 'es',
    messages: agentMessages.es,
    response: PERFORMANCE_RESPONSE_FIXTURE,
    selected: 'waitTime',
  };
  const { current } = mountComponent(PerformanceChart, props);
  const chart = findAll(current, 'div').find(
    (element) => (element as { props: Record<string, unknown> }).props.valueFormatter,
  ) as { props: ComponentProps<typeof LazyTimeSeriesChart> };
  expect(chart.props.valueFormatter?.(5.2)).toBe('5,2 segundos');
  expect(renderChart('waitTime', 'en').valueFormatter?.(5.2)).toBe('5.2 seconds');
});

it.each([
  ['totalTime', 10, { good: 10, poor: 20, higherIsBetter: false }],
  ['unanswered', 0.02, { good: 0.02, poor: 0.05, higherIsBetter: false }],
  ['dislikes', 0.1, { good: 0.1, poor: 0.25, higherIsBetter: false }],
  ['dictation', 0.3, { good: 0.3, poor: 0.8, higherIsBetter: false }],
  ['costSavings', 0.5, { good: 0.5, poor: 0.5, higherIsBetter: true }],
] as const)('uses the correct goal zones for %s', (selected, target, valueBands) => {
  const chart = renderChart(selected);
  expect(chart.referenceLines).toEqual([{ value: target, label: 'Meta' }]);
  expect(chart.valueBands).toEqual(valueBands);
});

it('renders an empty state when the selected value or day is unavailable', () => {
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
  } as PerformanceResponse;
  const { current } = mountComponent(PerformanceChart, {
    locale: 'en',
    messages: agentMessages.en,
    response,
    selected: 'waitTime',
  });
  expect(findAll(current, 'div').some((element) => getProps(element).ariaLabel)).toBe(false);
  expect(JSON.stringify(current)).toContain(agentMessages.en.performance.chart.empty);

  const invalidDateResponse = {
    ...PERFORMANCE_RESPONSE_FIXTURE,
    daily: [{ ...PERFORMANCE_RESPONSE_FIXTURE.daily[0], day: 'not-a-date' }],
  };
  const invalidDate = mountComponent(PerformanceChart, {
    locale: 'en',
    messages: agentMessages.en,
    response: invalidDateResponse,
    selected: 'waitTime',
  });
  expect(findAll(invalidDate.current, 'div').some((element) => getProps(element).ariaLabel)).toBe(
    false,
  );

  for (const key of [
    'unanswered',
    'dislikes',
    'costSavings',
    'failedChanges',
    'costPerQuestion',
  ] as const) {
    const empty = mountComponent(PerformanceChart, {
      locale: 'en',
      messages: agentMessages.en,
      response,
      selected: key,
    });
    expect(findAll(empty.current, 'div').some((element) => getProps(element).ariaLabel)).toBe(
      false,
    );
  }

  const missingCacheValue = {
    ...response,
    daily: [{ ...unavailable, day: '2026-11-30', inputTokens: 10, cachedInputTokens: null }],
  };
  const noCache = mountComponent(PerformanceChart, {
    locale: 'en',
    messages: agentMessages.en,
    response: missingCacheValue,
    selected: 'costSavings',
  });
  expect(findAll(noCache.current, 'div').some((element) => getProps(element).ariaLabel)).toBe(
    false,
  );
});

it('formats rates and prices and leaves informational goals without a target', () => {
  const rateChart = renderChart('unanswered', 'en');
  expect(rateChart.valueFormatter?.(0.25)).toBe('25%');
  expect(renderChart('unanswered', 'es').valueFormatter?.(0.25)).toBe('25%');
  const priceChart = renderChart('costPerQuestion', 'en');
  expect(priceChart.valueFormatter?.(0.25)).toContain('$0.25');
  expect(renderChart('costPerQuestion', 'es').valueFormatter?.(0.25)).toBe('USD 0.25');
  expect(priceChart.referenceLines).toEqual([]);
  expect(priceChart.valueBands).toBeUndefined();
});

/** Renders a selected chart and returns the time-series component props. */
function renderChart(
  selected: GoalKey,
  locale: 'en' | 'es' = 'es',
  response: PerformanceResponse = PERFORMANCE_RESPONSE_FIXTURE,
): ComponentProps<typeof LazyTimeSeriesChart> {
  const { current } = mountComponent(PerformanceChart, {
    locale,
    messages: agentMessages[locale],
    response,
    selected,
  });
  const element = findAll(current, 'div').find((item) => getProps(item).ariaLabel);
  return (element?.props ?? {}) as ComponentProps<typeof LazyTimeSeriesChart>;
}

/** Reads mounted element props as values supplied by the test renderer. */
function getProps(element: ReactElement): Record<string, unknown> {
  return element.props as Record<string, unknown>;
}
