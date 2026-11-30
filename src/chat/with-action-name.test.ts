import { describe, expect, it } from 'vitest';
import type { ActionDescriptor } from '@/lib/action-catalog/types';
import { withActionName } from './with-action-name';

describe('chat/with-action-name', () => {
  const byName = new Map([['users_list', { name: 'users.list' } as ActionDescriptor]]);

  it('returns the original action name of a known provider-safe tool', () => {
    expect(withActionName(byName, 'users_list')).toEqual({ actionName: 'users.list' });
  });

  it('returns an empty object for an unknown tool', () => {
    expect(withActionName(byName, 'nope')).toEqual({});
  });
});
