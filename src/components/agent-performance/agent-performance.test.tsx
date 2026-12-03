import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { agentMessages } from '../../messages';
import type { PerformanceReadResult } from '../../actions/read-performance';
import { PERFORMANCE_RESPONSE_FIXTURE } from '../../testing/performance-response';
import { evaluateGoals } from '../../performance/goals';
import { findAll, flushPromises, mountComponent } from '../../testing/react-hook-runtime';
import { readPerformanceAction } from '../../actions/read-performance';
import { AgentPerformance } from './agent-performance';

const mocks = vi.hoisted(() => ({ replace: vi.fn(), read: vi.fn() }));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal()),
  ...(await import('../../testing/react-hook-runtime')).reactMock,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock('@/components/dashboard/page-header', () => ({
  PageHeader: 'header',
  PageHeaderActions: 'div',
  PageHeaderDescription: 'p',
  PageHeaderTitle: 'h1',
}));
vi.mock('@/components/segmented', () => ({
  Segmented: 'div',
  SegmentedItem: 'button',
}));
vi.mock('../../actions/read-performance', () => ({
  readPerformanceAction: mocks.read,
}));
vi.mock('./subcomponents/performance-report', () => ({ PerformanceReport: 'mock-report' }));
vi.mock('./subcomponents/performance-state', () => ({ PerformanceState: 'mock-state' }));

const successfulResult: PerformanceReadResult = {
  status: 'success',
  data: {
    response: PERFORMANCE_RESPONSE_FIXTURE,
    goals: evaluateGoals(PERFORMANCE_RESPONSE_FIXTURE.current),
    diagnoses: [],
    questions: [],
    deltas: {},
  },
};

const mount = (initialResult: PerformanceReadResult = successfulResult) =>
  mountComponent(AgentPerformance, { locale: 'es', initialResult });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.read.mockResolvedValue(successfulResult);
});

it('renders the title, period selector, and successful report', () => {
  const { current } = mount();
  expect(getProps(findAll(current, 'h1')[0]).children).toBe(agentMessages.es.performance.title);
  const selector = findAll(current, 'div').find(
    (element) => getProps(element)['aria-label'] === 'Periodo',
  );
  expect(getProps(selector).value).toBe('7d');
  expect(getProps(selector).className).toContain('w-auto');
  expect(findAll(current, 'button').map((item) => getProps(item).children)).toEqual([
    'Hoy',
    '7d',
    '30d',
    '90d',
  ]);
  expect(
    findAll(current, 'button').every((item) =>
      String(getProps(item).className).includes('h-8 flex-none px-3.5'),
    ),
  ).toBe(true);
  expect(findAll(current, 'mock-report')).toHaveLength(1);
});

it('selects the default metric when a successful report has no goals', () => {
  const emptyGoals: PerformanceReadResult = {
    ...successfulResult,
    data: { ...successfulResult.data, goals: [] },
  };
  const { current } = mount(emptyGoals);
  expect(getProps(findAll(current, 'mock-report')[0]).selected).toBe('waitTime');
});

it('starts at seven days and shows the unavailable state', () => {
  const { current } = mount({ status: 'error' });
  const selector = findAll(current, 'div').find(
    (element) => getProps(element)['aria-label'] === 'Periodo',
  );
  expect(getProps(selector).value).toBe('7d');
  expect(findAll(current, 'mock-state')).toHaveLength(1);
});

it('retries an unavailable report for the current period', async () => {
  const mounted = mount({ status: 'error' });
  const state = findAll(mounted.current, 'mock-state')[0];
  (getProps(state).onRetry as () => void)();
  await flushPromises();
  expect(mocks.replace).toHaveBeenCalledWith('/dashboard/extensions/agent/performance?range=7d', {
    scroll: false,
  });
  expect(readPerformanceAction).toHaveBeenCalledWith('7d');
});

it('passes a selected goal through so the chart can change', () => {
  const mounted = mount();
  const report = findAll(mounted.current, 'mock-report')[0];
  (getProps(report).onSelect as (key: string) => void)('totalTime');
  mounted.rerender();
  expect(getProps(findAll(mounted.current, 'mock-report')[0]).selected).toBe('totalTime');
});

it('reloads the selected period and ignores unknown selector values', async () => {
  const mounted = mount();
  const selector = findAll(mounted.current, 'div').find(
    (element) => getProps(element)['aria-label'] === 'Periodo',
  );
  const onValueChange = getProps(selector).onValueChange as (value: string) => void;
  onValueChange('30d');
  onValueChange('14d');
  await flushPromises();
  expect(mocks.replace).toHaveBeenCalledTimes(1);
  expect(mocks.replace).toHaveBeenCalledWith('/dashboard/extensions/agent/performance?range=30d', {
    scroll: false,
  });
  expect(readPerformanceAction).toHaveBeenCalledTimes(1);
  expect(readPerformanceAction).toHaveBeenCalledWith('30d');
});

/** Reads a mounted element's props as values supplied by the test renderer. */
function getProps(element: ReactElement | undefined): Record<string, unknown> {
  return (element?.props ?? {}) as Record<string, unknown>;
}
