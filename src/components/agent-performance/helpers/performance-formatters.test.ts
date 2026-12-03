import { expect, it } from 'vitest';
import { agentMessages } from '../../../messages';
import type { GoalKey } from '../../../performance/types';
import {
  formatMetricValue,
  formatPerformanceDelta,
  formatPerformanceTarget,
} from './performance-formatters';

it('formats durations, rates, costs, unavailable values, and deltas', () => {
  expect(formatMetricValue('waitTime', 5800, 'es', agentMessages.es.performance)).toBe('5,8 s');
  expect(formatMetricValue('unanswered', 0.02, 'en', agentMessages.en.performance)).toBe('2%');
  expect(formatMetricValue('costSavings', 0.5, 'es', agentMessages.es.performance)).toBe('50 %');
  expect(formatMetricValue('costPerQuestion', 0.125, 'en', agentMessages.en.performance)).toBe(
    '$0.13',
  );
  expect(formatMetricValue('totalTime', null, 'en', agentMessages.en.performance)).toBe('—');
  expect(formatMetricValue('dictation', Number.NaN, 'en', agentMessages.en.performance)).toBe('—');
  expect(formatMetricValue('failedChanges', 0.5, 'en', agentMessages.en.performance)).toBe('50%');
  expect(formatMetricValue('dislikes', 0.1, 'es', agentMessages.es.performance)).toBe('10 %');
  expect(formatMetricValue('costPerQuestion', 0.25, 'es', agentMessages.es.performance)).toBe(
    'US$0,25',
  );
  expect(formatMetricValue('unknown' as GoalKey, 3, 'en', agentMessages.en.performance)).toBe('3');
  expect(formatPerformanceDelta(-4.7, 'en')).toBe('−4.7%');
  expect(formatPerformanceTarget('waitTime', 'es')).toBe('2 s');
  expect(formatPerformanceTarget('costSavings', 'es')).toBe('50 %');
  expect(formatPerformanceTarget('costPerQuestion', 'en')).toBe('');
});
