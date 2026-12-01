import type { ComponentProps, ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import { agentMessages } from '../../../messages';
import type { AgentPerformanceData } from '../../../actions/read-performance';
import { PERFORMANCE_RESPONSE_FIXTURE } from '../../../testing/performance-response';
import { evaluateGoals } from '../../../performance/goals';
import type { Diagnosis, GoalResult } from '../../../performance/types';
import { findAll, mountComponent } from '../../../testing/react-hook-runtime';
import { PerformanceReport } from './performance-report';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal()),
  ...(await import('../../../testing/react-hook-runtime')).reactMock,
}));
vi.mock('@/components/dashboard', () => ({}));
vi.mock('@/components/panel', () => ({ Panel: 'section' }));
vi.mock('@/components/panel-heading', () => ({ PanelHeading: 'header' }));
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('../helpers/performance-formatters', () => ({
  formatPerformanceDelta: () => '+2%',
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
  const heading = findAll(current, 'header')[0] as unknown as {
    props: Record<string, unknown>;
  };
  expect(heading.props.title).toBe(agentMessages.en.performance.empty.insufficientTitle);
  const score = getProps(
    findAll(current, 'div').find((element) => getProps(element).role === 'img'),
  );
  expect(score.style).toMatchObject({
    background: 'conic-gradient(var(--muted-foreground) 0%, var(--segmented-active) 0)',
  });
});

it.each([
  ['good', 'var(--success)'],
  ['improve', 'var(--warning)'],
] as const)('uses the %s score color when it is the only evaluated state', (status, color) => {
  const goal: GoalResult = {
    key: 'waitTime',
    status,
    value: 1000,
    target: 'target',
  };
  const { current } = mountComponent(PerformanceReport, {
    ...props,
    data: { ...data, goals: [goal] },
  });
  const score = getProps(
    findAll(current, 'div').find((element) => getProps(element).role === 'img'),
  );
  expect(score.style).toMatchObject({
    background: `conic-gradient(${color} ${status === 'good' ? 100 : 0}%, var(--segmented-active) 0)`,
  });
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
