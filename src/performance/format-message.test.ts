import { expect, it } from 'vitest';
import { agentMessages } from '../messages';
import { formatMessage } from './format-message';

it('formats nested messages and string, number, and list values', () => {
  expect(formatMessage(agentMessages.es, 'performance.diagnostics.waitTime.title')).toBe(
    'El agente tarda mucho en empezar a contestar',
  );
  expect(
    formatMessage(agentMessages.es, 'performance.overviewSummary', {
      met: 3,
      total: 7,
    }),
  ).toBe('Cumples 3 de 7 metas.');
  expect(
    formatMessage(agentMessages.en, 'performance.diagnostics.dislikes.body', {
      comments: ['first', 'second'],
    }),
  ).toBe('Recent comments: first; second.');
  expect(formatMessage(agentMessages.en, 'not.a.real.key')).toBe('not.a.real.key');
  expect(formatMessage(agentMessages.en, 'performance.overviewSummary', { met: 1 })).toBe(
    '1 of  goals met.',
  );
});
