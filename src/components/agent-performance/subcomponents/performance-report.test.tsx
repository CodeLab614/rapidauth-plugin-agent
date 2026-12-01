import type { ComponentProps, ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import { agentMessages } from '../../../messages';
import type { AgentPerformanceData } from '../../../actions/read-performance';
import { PERFORMANCE_RESPONSE_FIXTURE } from '../../../testing/performance-response';
import { evaluateGoals } from '../../../performance/goals';
import type { Diagnosis, GoalResult } from '../../../performance/types';
import { findAll, mountComponent } from '../../../testing/react-hook-runtime';
import { PerformanceReport } from './performance-report';

const chartState = vi.hoisted(() => ({ colorsAvailable: true }));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal()),
  ...(await import('../../../testing/react-hook-runtime')).reactMock,
}));
vi.mock('@/components/panel', () => ({ Panel: 'section' }));
vi.mock('@/components/panel-heading', () => ({ PanelHeading: 'header' }));
vi.mock('@/components/dashboard/monitor/subcomponents/score-overview-card', () => ({
  ScoreOverviewCard: 'score-card',
}));
vi.mock('@/components/charts/base-chart', () => ({ BaseChart: 'score-gauge' }));
vi.mock('@/components/charts/hooks/use-chart-colors', () => ({
  useChartColors: () =>
    chartState.colorsAvailable
      ? {
          series: ['#111', '#222'],
          palette: ['#111', '#222', '#333'],
          status: { success: '#0a0', warning: '#fa0', destructive: '#a00' },
          data: { teal: '#0aa', orange: '#f80', violet: '#80f' },
          foreground: '#111',
          mutedForeground: '#666',
          border: '#ddd',
          background: '#fff',
          popover: '#fff',
          popoverForeground: '#111',
          piece: '#fff',
          muted: '#eee',
          surface: '#fff',
          fontSans: 'sans-serif',
          fontMono: 'monospace',
        }
      : null,
}));
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('../helpers/performance-formatters', () => ({
  formatPerformanceDelta: () => '+2%',
  formatPerformanceTarget: () => '2 segundos',
}));
vi.mock('./performance-chart', () => ({ PerformanceChart: 'mock-chart' }));
vi.mock('./performance-goal-tabs', () => ({ PerformanceGoalTabs: 'mock-tabs' }));

const data: AgentPerformanceData = {
  response: PERFORMANCE_RESPONSE_FIXTURE,
  goals: evaluateGoals(PERFORMANCE_RESPONSE_FIXTURE.current),
  diagnoses: [],
  questions: [
    {
      turnId: 'own',
      startedAt: '2026-11-29T14:55:00.000Z',
      reason: 'slow',
      totalMs: 7700,
      question: 'My private question',
      conversationPath: '/dashboard/extensions/agent/chat/own',
      langfusePath: 'https://langfuse.example/trace/own',
    },
    {
      turnId: 'other',
      startedAt: '2026-11-29T14:57:00.000Z',
      reason: 'dislike',
      comment: 'Private comment',
    },
    {
      turnId: 'missing',
      startedAt: '2026-11-29T15:00:00.000Z',
      reason: 'error',
    },
    {
      turnId: 'rounds',
      startedAt: '2026-11-29T15:01:00.000Z',
      reason: 'many_rounds',
      rounds: 3,
    },
  ],
  deltas: {},
};

const props: ComponentProps<typeof PerformanceReport> = {
  data,
  locale: 'es',
  messages: agentMessages.es,
  selected: 'waitTime',
  onSelect: vi.fn(),
  isPending: false,
};

it('shows only linked own questions and hides comments from other people', () => {
  const { current } = mountComponent(PerformanceReport, props);
  const visibleText = renderText(current);
  expect(visibleText).toContain('My private question');
  expect(visibleText).toContain('Chat de otra persona');
  expect(visibleText).not.toContain('Private comment');
  const links = findAll(current, 'a') as unknown as { props: Record<string, unknown> }[];
  expect(links.map(({ props: link }) => link.href)).toEqual([
    '/dashboard/extensions/agent/chat/own',
    'https://langfuse.example/trace/own',
  ]);
});

it('renders missing turn rows and the low-volume notice without crashing', () => {
  const lowVolume = {
    ...props,
    data: {
      ...data,
      response: { ...data.response, current: { ...data.response.current, turns: 4 } },
      questions: data.questions.filter(({ turnId }) => turnId === 'missing'),
    },
  };
  const { current } = mountComponent(PerformanceReport, lowVolume);
  const headings = findAll(current, 'header') as unknown as { props: Record<string, unknown> }[];
  expect(headings[0].props.title).toBe(agentMessages.es.performance.empty.insufficientTitle);
  expect(renderText(current)).toContain('Chat de otra persona');
});

it('shows an empty message when there are no questions to review', () => {
  const { current } = mountComponent(PerformanceReport, {
    ...props,
    data: { ...data, questions: [] },
  });
  expect(renderText(current)).toContain(agentMessages.es.performance.reviews.empty);
});

it('shows readable diagnoses, setup notes, and the empty score state', () => {
  const diagnoses: Diagnosis[] = [
    {
      id: 'wait-share',
      severity: 'improve',
      titleKey: 'performance.diagnostics.waitTime.title',
      bodyKey: 'performance.diagnostics.waitTime.body',
      bodyValues: { modelShare: 0.9917850181008075 },
      actions: [],
    },
    {
      id: 'known-action',
      severity: 'bad',
      titleKey: 'performance.diagnostics.action.title',
      bodyKey: 'performance.diagnostics.action.body',
      bodyValues: { actionName: 'users.update', failures: 2 },
      actions: [
        {
          who: 'you',
          key: 'performance.diagnostics.action.action.checkDashboard',
          values: { actionName: 'users.update' },
        },
        {
          who: 'you',
          key: 'performance.diagnostics.action.action.checkDashboard',
          values: { actionName: 'unknown.action' },
        },
        {
          who: 'code',
          key: 'performance.diagnostics.action.action.reviewAction',
          values: { actionName: 'users.update' },
        },
        { who: 'code', key: 'performance.diagnostics.action.action.reviewAction' },
      ],
    },
    {
      id: 'no-values',
      severity: 'improve',
      titleKey: 'performance.diagnostics.waitTime.title',
      bodyKey: 'performance.diagnostics.waitTime.body',
      actions: [],
    },
  ];
  const goals: GoalResult[] = [
    { key: 'waitTime', status: 'insufficient', value: null, target: 'target' },
    { key: 'costPerQuestion', status: 'informative', value: 0.19, target: 'info' },
  ];
  const { current } = mountComponent(PerformanceReport, {
    ...props,
    locale: 'en',
    messages: agentMessages.en,
    data: {
      ...data,
      response: {
        ...PERFORMANCE_RESPONSE_FIXTURE,
        allEnvironments: true,
        current: { ...PERFORMANCE_RESPONSE_FIXTURE.current, turns: 4 },
      },
      goals,
      diagnoses,
      questions: [
        {
          turnId: 'own-dislike',
          startedAt: '2026-11-29T14:55:00.000Z',
          reason: 'dislike',
          conversationPath: '/dashboard/extensions/agent/chat/own',
        },
        {
          turnId: 'own-comment',
          startedAt: '2026-11-29T14:56:00.000Z',
          reason: 'dislike',
          comment: 'Helpful feedback',
          conversationPath: '/dashboard/extensions/agent/chat/own',
        },
      ],
    },
  });

  const visibleText = renderText(current);
  const tabs = getProps(findAll(current, 'mock-tabs')[0]);
  expect((tabs.formatDelta as (value: number) => string)(4)).toBe('+2%');
  expect(visibleText).toContain('Includes information from every environment.');
  expect(visibleText).toContain('Helpful feedback');
  expect(visibleText).toContain('Review the users.update action');
  expect(visibleText).toContain('unknown.action');
  expect(visibleText).toContain('99% of the wait comes from the AI.');
  expect(visibleText).not.toContain('Comments: .');
  const heading = findAll(current, 'header')[0] as unknown as {
    props: Record<string, unknown>;
  };
  expect(heading.props.title).toBe(agentMessages.en.performance.empty.insufficientTitle);
});

it('uses the Monitor score card for the overview meter', () => {
  const { current } = mountComponent(PerformanceReport, props);
  const scoreCard = findAll(current, 'score-gauge')[0] as {
    props: Record<string, unknown>;
  };
  expect(scoreCard.props).toMatchObject({
    height: 127,
    ariaLabel: 'Metas cumplidas: 0/7',
  });
  const option = scoreCard.props.option as {
    series: {
      data: { value: number }[];
      detail: { formatter: (value: number) => string };
      progress: { itemStyle: { color: string } };
    }[];
  };
  expect(option.series[0].data[0].value).toBe(0);
  expect(option.series[0].detail.formatter(0)).toBe('0/7');
  const { progress: poorProgress } = option.series[0];
  expect(poorProgress.itemStyle.color).toBe('#a00');
  expect(renderText(current)).toContain('Hay problemas');
});

it('uses the Monitor good rating at a full score', () => {
  const { current } = mountComponent(PerformanceReport, {
    ...props,
    data: {
      ...data,
      goals: [{ key: 'waitTime', status: 'good', value: 1000, target: 'target' }],
    },
  });
  const [scoreGauge] = findAll(current, 'score-gauge');
  const { option } = scoreGauge.props as {
    option: { series: { progress: { itemStyle: { color: string } } }[] };
  };
  const [goodGaugeSeries] = option.series;
  const { progress: goodProgress } = goodGaugeSeries;
  expect(goodProgress.itemStyle.color).toBe('#0a0');
  expect(renderText(current)).toContain('Va bien');
});

it('uses the Monitor middle rating at a half score', () => {
  const { current } = mountComponent(PerformanceReport, {
    ...props,
    data: {
      ...data,
      goals: [
        { key: 'waitTime', status: 'good', value: 1000, target: 'target' },
        { key: 'totalTime', status: 'improve', value: 15000, target: 'target' },
      ],
    },
  });
  const [scoreGauge] = findAll(current, 'score-gauge');
  const { option } = scoreGauge.props as {
    option: { series: { progress: { itemStyle: { color: string } } }[] };
  };
  const [improveGaugeSeries] = option.series;
  const { progress: improveProgress } = improveGaugeSeries;
  expect(improveProgress.itemStyle.color).toBe('#fa0');
  expect(renderText(current)).toContain('Necesita mejorar');
});

it('uses a singular unanswered diagnosis title and omits empty comment text', () => {
  const diagnosis: Diagnosis = {
    id: 'unanswered',
    severity: 'bad',
    titleKey: 'performance.diagnostics.unanswered.title',
    bodyKey: 'performance.diagnostics.unanswered.reason.providerUnavailable',
    bodyValues: { count: 1 },
    actions: [],
  };
  const { current } = mountComponent(PerformanceReport, {
    ...props,
    data: {
      ...data,
      diagnoses: [
        diagnosis,
        {
          id: 'empty-comments',
          severity: 'improve',
          titleKey: 'performance.diagnostics.dislikes.title',
          bodyKey: 'performance.diagnostics.dislikes.body',
          bodyValues: { comments: '' },
          actions: [],
        },
      ],
    },
  });
  const visibleText = renderText(current);
  expect(visibleText).toContain('1 pregunta se quedó sin respuesta');
  expect(visibleText).not.toContain('Comentarios recientes: .');
});

it('uses the plural unanswered title for more than one question', () => {
  const { current } = mountComponent(PerformanceReport, {
    ...props,
    data: {
      ...data,
      diagnoses: [
        {
          id: 'unanswered-plural',
          severity: 'bad',
          titleKey: 'performance.diagnostics.unanswered.title',
          bodyKey: 'performance.diagnostics.unanswered.reason.providerUnavailable',
          bodyValues: { count: 2 },
          actions: [],
        },
      ],
    },
  });
  expect(renderText(current)).toContain('2 preguntas se quedaron sin respuesta');
});

it('keeps the overview content when theme colors are not ready', () => {
  chartState.colorsAvailable = false;
  const { current } = mountComponent(PerformanceReport, props);
  const gauge = findAll(current, 'score-gauge')[0];
  expect((gauge.props as { option: unknown }).option).toBeNull();
  chartState.colorsAvailable = true;
});

/** Collects visible text without reading data passed to child components. */
function renderText(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(renderText).join(' ');
  }
  if (typeof value === 'object' && value !== null && 'props' in value) {
    const propsValue = (value as { props?: { children?: unknown } }).props;
    return renderText(propsValue?.children);
  }
  return '';
}

/** Reads mounted element props as values supplied by the test renderer. */
function getProps(element: ReactElement | undefined): Record<string, unknown> {
  return (element?.props ?? {}) as Record<string, unknown>;
}
