import type { ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import type { GoalResult } from '../../../performance/types';
import { agentMessages } from '../../../messages';
import { findAll, mountComponent } from '../../../testing/react-hook-runtime';
import { PerformanceGoalTabs } from './performance-goal-tabs';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal()),
  ...(await import('../../../testing/react-hook-runtime')).reactMock,
}));
vi.mock('@/components/ui/badge', () => ({ Badge: 'span' }));
vi.mock('../helpers/performance-formatters', () => ({
  formatMetricValue: () => '5,8 segundos',
}));

const goals: GoalResult[] = [
  { key: 'waitTime', status: 'bad', value: 5800, target: 'under 2 seconds' },
  { key: 'totalTime', status: 'good', value: 8000, target: 'under 10 seconds' },
  { key: 'unanswered', status: 'improve', value: 0.03, target: 'under 2%' },
  { key: 'failedChanges', status: 'insufficient', value: null, target: 'under 2%' },
  { key: 'dislikes', status: 'informative', value: 0.2, target: 'no goal' },
];

const props: ComponentProps<typeof PerformanceGoalTabs> = {
  locale: 'es',
  messages: agentMessages.es.performance,
  goals,
  labels: Object.fromEntries(
    goals.map((goal) => [
      goal.key,
      {
        title: goal.key,
        description: 'description',
        target: goal.target,
        status: {
          good: 'Bien',
          improve: 'Mejorable',
          bad: 'Mal',
          insufficient: 'Pocos datos',
          informative: 'Info',
        },
      },
    ]),
  ) as ComponentProps<typeof PerformanceGoalTabs>['labels'],
  selected: 'waitTime',
  onSelect: vi.fn(),
  deltas: {
    waitTime: { value: 20, better: false },
    totalTime: { value: 10, better: true },
  },
  formatDelta: (value) => `${value}%`,
};

it('renders goals in the supplied worst-first order and reports selection', () => {
  const mounted = mountComponent(PerformanceGoalTabs, props);
  const buttons = findAll(mounted.current, 'button') as unknown as {
    props: Record<string, unknown>;
  }[];
  expect(buttons).toHaveLength(5);
  expect(buttons[0].props['aria-pressed']).toBe(true);
  expect(buttons[1].props['aria-pressed']).toBe(false);
  (buttons[4].props.onClick as () => void)();
  expect(props.onSelect).toHaveBeenCalledWith('dislikes');
  const statuses = buttons.map((button) => JSON.stringify(button.props.children));
  expect(statuses.join(' ')).toContain('bg-warning');
  expect(statuses.join(' ')).toContain('bg-muted-foreground');
  expect(findAll(mounted.current, 'span').length).toBeGreaterThanOrEqual(2);
});
