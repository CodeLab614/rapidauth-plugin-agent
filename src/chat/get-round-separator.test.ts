import { describe, expect, it } from 'vitest';
import { getRoundSeparator } from './get-round-separator';

describe('chat/get-round-separator', () => {
  it('separates the first text of a new round from the text already written', () => {
    expect(getRoundSeparator('Primero busco a la usuaria.', '')).toBe('\n\n');
  });

  it('adds nothing inside a round, before any text or after whitespace', () => {
    expect(getRoundSeparator('Primero busco', 'Primero busco')).toBe('');
    expect(getRoundSeparator('', '')).toBe('');
    expect(getRoundSeparator('   ', '')).toBe('');
    expect(getRoundSeparator('Listo.\n', '')).toBe('');
  });
});
