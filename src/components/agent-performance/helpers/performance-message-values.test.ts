import { expect, it } from 'vitest';
import { agentMessages } from '../../../messages';
import { formatPerformanceMessageValues } from './performance-message-values';

it('formats fractions, counts, money, and other numbers with each locale', () => {
  expect(
    formatPerformanceMessageValues(
      {
        modelShare: 0.9917850181008075,
        failures: 2,
        avgRounds: 2.5,
        totalCost: 0.125,
        actionName: 'users.update',
      },
      'es',
      agentMessages.es.performance,
    ),
  ).toEqual({
    modelShare: '99 %',
    failures: '2',
    avgRounds: '2,5',
    totalCost: 'US$0,13',
    actionName: 'users.update',
  });
  expect(
    formatPerformanceMessageValues(
      { modelShare: 0.9917850181008075, count: 1234 },
      'en',
      agentMessages.en.performance,
    ),
  ).toEqual({ modelShare: '99%', count: '1,234' });
});

it('returns an empty value map when a message has no placeholders', () => {
  expect(formatPerformanceMessageValues(undefined, 'en', agentMessages.en.performance)).toEqual({});
});
