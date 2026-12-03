import { getFormatters } from '@/components/formatters';
import type { Locale } from '@/lib/i18n/locale';
import type { AgentMessages } from '../../../messages';

// Values that can be inserted into localized performance messages.
export type PerformanceMessageValues = Record<string, string | number | string[]>;

/** Formats every numeric message value with the host formatter for its meaning and locale. */
export function formatPerformanceMessageValues(
  values: PerformanceMessageValues | undefined,
  locale: Locale,
  messages: AgentMessages['performance'],
): Record<string, string | string[]> {
  if (!values) {
    return {};
  }

  const formatters = getFormatters(locale);
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      if (typeof value !== 'number') {
        return [key, value];
      }
      if (/share|percent/i.test(key)) {
        return [key, formatters.percent(value * 100, 'percentWhole')];
      }
      if (/cost|price|amount|savings/i.test(key)) {
        return [key, `${messages.units.costPrefix}${formatters.number(value, 'fixed2')}`];
      }
      if (/^avgRounds$/i.test(key)) {
        return [key, formatters.number(value, 'decimal')];
      }
      if (/count|failures|^met$|^total$|rounds|turns|attempts/i.test(key)) {
        return [key, formatters.number(value, 'integer')];
      }
      return [key, formatters.number(value, 'decimal')];
    }),
  );
}
