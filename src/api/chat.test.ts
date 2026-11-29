import { expect, it } from 'vitest';
import { POST } from './chat';

it('returns 501 Not implemented with private no-store cache headers', async () => {
  const response = POST();

  expect(response.status).toBe(501);
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  await expect(response.json()).resolves.toEqual({ error: 'Not implemented' });
});
