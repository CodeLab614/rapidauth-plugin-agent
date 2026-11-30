import { describe, expect, it } from 'vitest';
import { sortProviderModels } from './sort-provider-models';

// The list Anthropic returns today, alphabetical by id.
const ANTHROPIC_MODELS = [
  'claude-fable-5',
  'claude-fable-5-1',
  'claude-fable-5-2',
  'claude-haiku-4-5-20251001',
  'claude-haiku-5-5',
  'claude-opus-4-5-20251101',
  'claude-opus-4-6',
  'claude-opus-4-7',
  'claude-opus-4-8',
  'claude-opus-5',
  'claude-opus-5-5',
  'claude-sonnet-4-5-20250929',
  'claude-sonnet-4-6',
  'claude-sonnet-5',
  'claude-sonnet-5-5',
  'claude-instant-1',
  'claude-2',
].map((id) => ({ id, name: id }));

describe('chat/sort-provider-models', () => {
  it('puts the latest of each Claude family first, then earlier versions newest first', () => {
    const sorted = sortProviderModels('anthropic', ANTHROPIC_MODELS);
    expect(sorted.map((item) => item.id)).toEqual([
      'claude-opus-5-5',
      'claude-fable-5-2',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
      'claude-fable-5-1',
      'claude-opus-5',
      'claude-fable-5',
      'claude-sonnet-5',
      'claude-opus-4-8',
      'claude-opus-4-7',
      'claude-opus-4-6',
      'claude-sonnet-4-6',
      'claude-opus-4-5-20251101',
      'claude-sonnet-4-5-20250929',
      'claude-haiku-4-5-20251001',
      'claude-2',
      'claude-instant-1',
    ]);
    expect(sorted[0]).toMatchObject({ family: 'opus', latest: true });
    expect(sorted[4]).toMatchObject({ family: 'fable', latest: false });
    expect(sorted.at(-1)).toMatchObject({ family: null, latest: false });
  });

  it('orders other providers by newest version number, then by name', () => {
    const sorted = sortProviderModels('openai', [
      { id: 'gpt-4.1', name: 'GPT-4.1' },
      { id: 'gpt-5.5-mini', name: 'GPT-5.5 mini' },
      { id: 'gpt-5.5', name: 'GPT-5.5' },
      { id: 'o-preview', name: 'o preview' },
    ]);
    expect(sorted.map((item) => item.id)).toEqual([
      'gpt-5.5',
      'gpt-5.5-mini',
      'gpt-4.1',
      'o-preview',
    ]);
    expect(sorted[0]).toMatchObject({ family: null, latest: false });
  });
});
