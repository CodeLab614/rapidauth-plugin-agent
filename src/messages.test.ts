import { expect, it } from 'vitest';
import { flattenCatalog } from '@/lib/i18n/catalog';
import { agentMessages } from './messages';

it('provides matching non-empty agent messages in both languages', () => {
  const enFlat = flattenCatalog(agentMessages.en);
  const esFlat = flattenCatalog(agentMessages.es);
  const enKeys = Object.keys(enFlat).sort();
  const esKeys = Object.keys(esFlat).sort();

  expect(enKeys).toEqual(esKeys);
  expect(enKeys.length).toBeGreaterThan(0);

  for (const key of enKeys) {
    expect(enFlat[key].trim().length).toBeGreaterThan(0);
    expect(esFlat[key].trim().length).toBeGreaterThan(0);
  }
});
