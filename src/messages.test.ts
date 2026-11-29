import { expect, it } from 'vitest';
import { flattenCatalog } from '@/lib/i18n/catalog';
import { agentMessages } from './messages';

// Every dot-separated message key segment must be camelCase.
const CAMEL_CASE_SEGMENT = /^[a-z][a-zA-Z0-9]*$/;

it('provides matching non-empty camelCase agent messages in both languages', () => {
  const enFlat = flattenCatalog(agentMessages.en);
  const esFlat = flattenCatalog(agentMessages.es);
  const enKeys = Object.keys(enFlat).sort();
  const esKeys = Object.keys(esFlat).sort();

  expect(enKeys).toEqual(esKeys);
  expect(enKeys.length).toBeGreaterThan(0);

  for (const key of enKeys) {
    for (const segment of key.split('.')) {
      expect(segment).toMatch(CAMEL_CASE_SEGMENT);
    }
    expect(enFlat[key].trim().length).toBeGreaterThan(0);
    expect(esFlat[key].trim().length).toBeGreaterThan(0);
  }
});
