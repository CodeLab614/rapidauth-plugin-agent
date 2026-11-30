import { describe, expect, it } from 'vitest';
import type { ProviderKeySummary } from '../../keys/read-provider-keys';
import {
  appendDictatedText,
  mergeSensitiveOutputs,
  readHttpErrorCode,
  resolveInitialProvider,
  upsertConversation,
  upsertLiveToolStatus,
} from './chat-panel-helpers';

const sampleKeys: ProviderKeySummary[] = [
  {
    id: 'k1',
    provider: 'anthropic',
    last4: '1111',
    defaultModel: 'claude-sonnet-4-5',
    defaultModelName: 'Claude Sonnet 4.5',
    keyMismatch: false,
    updatedAt: '2026-11-29T00:00:00.000Z',
  },
  {
    id: 'k2',
    provider: 'openai',
    last4: '2222',
    defaultModel: 'gpt-4.1',
    defaultModelName: 'GPT-4.1',
    keyMismatch: false,
    updatedAt: '2026-11-29T00:00:00.000Z',
  },
];

describe('chat-panel-helpers', () => {
  it('resolves the active conversation provider when available or falls back to the first key', () => {
    expect(resolveInitialProvider(sampleKeys, 'openai')).toBe('openai');
    expect(resolveInitialProvider(sampleKeys, 'google')).toBe('anthropic');
    expect(resolveInitialProvider([], 'openai')).toBe('');
  });

  it('appends new tool statuses and updates existing ones in place', () => {
    const added = upsertLiveToolStatus([], {
      toolCallId: 'c1',
      toolName: 'users.list',
      status: 'running',
    });
    expect(added).toEqual([{ toolCallId: 'c1', toolName: 'users.list', status: 'running' }]);

    const updated = upsertLiveToolStatus(added, {
      toolCallId: 'c1',
      toolName: 'users.list',
      status: 'done',
    });
    expect(updated).toEqual([{ toolCallId: 'c1', toolName: 'users.list', status: 'done' }]);
  });

  it('extracts closed error codes from JSON responses and ignores invalid bodies', async () => {
    const jsonRes = new Response(JSON.stringify({ code: 'PROVIDER_UNAVAILABLE' }), { status: 502 });
    await expect(readHttpErrorCode(jsonRes)).resolves.toBe('PROVIDER_UNAVAILABLE');

    const badJsonRes = new Response('plain error', { status: 500 });
    await expect(readHttpErrorCode(badJsonRes)).resolves.toBeNull();
    await expect(readHttpErrorCode(Response.json(null, { status: 500 }))).resolves.toBeNull();
    await expect(
      readHttpErrorCode(Response.json({ code: 502 }, { status: 500 })),
    ).resolves.toBeNull();
  });

  it('merges browser-only sensitive outputs while deduplicating exact key/value pairs', () => {
    const initial = [{ key: 'temporaryPassword', value: 'Temp#1234' }];
    expect(mergeSensitiveOutputs(initial, [])).toBe(initial);
    expect(
      mergeSensitiveOutputs(initial, [
        { key: 'temporaryPassword', value: 'Temp#1234' },
        { key: 'recoveryCode', value: 'REC-999' },
      ]),
    ).toEqual([
      { key: 'temporaryPassword', value: 'Temp#1234' },
      { key: 'recoveryCode', value: 'REC-999' },
    ]);
  });
});

describe('upsertConversation', () => {
  const first = {
    id: 'conv-1',
    title: 'First',
    provider: 'anthropic',
    model: 'claude',
    updatedAt: '2026-11-29T01:00:00.000Z',
  };
  const second = { ...first, id: 'conv-2', title: 'Second' };

  it('moves an updated conversation to the top without duplicating it', () => {
    const updated = { ...first, title: 'First renamed' };
    expect(upsertConversation([second, first], updated)).toEqual([updated, second]);
  });

  it('prepends a new conversation', () => {
    expect(upsertConversation([first], second)).toEqual([second, first]);
  });
});

describe('appendDictatedText', () => {
  it('returns the existing draft when the dictation is blank', () => {
    expect(appendDictatedText('Hola', '   ')).toBe('Hola');
  });

  it('uses the trimmed dictation when the draft is empty', () => {
    expect(appendDictatedText('', '  lista usuarios ')).toBe('lista usuarios');
  });

  it('adds one space only when the draft does not end in whitespace', () => {
    expect(appendDictatedText('Hola', 'mundo')).toBe('Hola mundo');
    expect(appendDictatedText('Hola ', 'mundo')).toBe('Hola mundo');
  });
});
