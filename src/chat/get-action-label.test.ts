import { describe, expect, it } from 'vitest';
import { getActionLabel, humanizeActionName, toLabelKey } from './get-action-label';

describe('chat/get-action-label', () => {
  it('humanizes dotted camelCase names without the section', () => {
    expect(humanizeActionName('monitor.speedSummary')).toBe('speed summary');
    expect(humanizeActionName('users_list')).toBe('users list');
    expect(humanizeActionName('')).toBe('');
  });

  it('builds camelCase catalog keys', () => {
    expect(toLabelKey('users.resetPassword')).toBe('usersResetPassword');
    expect(toLabelKey('plain')).toBe('plain');
  });

  it('returns the localized label of a known action', () => {
    expect(getActionLabel('en', 'users.list')).toBe('the user list');
    expect(getActionLabel('es', 'users.list')).toBe('la lista de usuarios');
  });

  it('labels the secure card traces in both languages', () => {
    expect(getActionLabel('en', 'ui.enableTwoFactor')).toBe('the two-step verification setup');
    expect(getActionLabel('es', 'ui.enableTwoFactor')).toBe(
      'la activación de la verificación en dos pasos',
    );
  });

  it('falls back to a humanized name for unknown actions', () => {
    expect(getActionLabel('es', 'monitor.speedSummary')).toBe('speed summary');
    expect(getActionLabel('en', 'crm.contacts.exportAll')).toBe('contacts export all');
  });

  it('uses the tool name when the action name is missing', () => {
    expect(getActionLabel('en', undefined, 'get_users')).toBe('get users');
    expect(getActionLabel('en', undefined)).toBe('');
  });
});
