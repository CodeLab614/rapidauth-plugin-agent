import { expect, it, vi } from 'vitest';
import { AgentPerformance } from '.';

vi.mock('./agent-performance', () => ({ AgentPerformance: () => null }));

it('exports the page component used by the performance route', () => {
  expect(AgentPerformance).toBeTypeOf('function');
});
