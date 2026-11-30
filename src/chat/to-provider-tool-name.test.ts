import { describe, expect, it } from 'vitest';
import { MAX_PROVIDER_TOOL_NAME_LENGTH, toProviderToolName } from './to-provider-tool-name';

// Pattern Anthropic enforces on tool names; OpenAI enforces the same characters with 64 max.
const PROVIDER_TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

describe('chat/to-provider-tool-name', () => {
  it('replaces dots and other unsupported characters with underscores', () => {
    expect(toProviderToolName('users.list', new Set())).toBe('users_list');
    expect(toProviderToolName('my-plugin.tasks.add', new Set())).toBe('my-plugin_tasks_add');
    expect(toProviderToolName('weird name/é', new Set())).toMatch(PROVIDER_TOOL_NAME_PATTERN);
  });

  it('keeps names unique within one catalog', () => {
    const taken = new Set(['users_list', 'users_list_2']);
    expect(toProviderToolName('users.list', taken)).toBe('users_list_3');
  });

  it('caps the length at 64 characters, including the uniqueness suffix', () => {
    const long = `plugin.${'a'.repeat(80)}`;
    const first = toProviderToolName(long, new Set());
    expect(first).toHaveLength(MAX_PROVIDER_TOOL_NAME_LENGTH);
    const second = toProviderToolName(long, new Set([first]));
    expect(second).toHaveLength(MAX_PROVIDER_TOOL_NAME_LENGTH);
    expect(second.endsWith('_2')).toBe(true);
  });

  it('falls back to a generic name when nothing is left', () => {
    expect(toProviderToolName('', new Set())).toBe('tool');
  });
});
