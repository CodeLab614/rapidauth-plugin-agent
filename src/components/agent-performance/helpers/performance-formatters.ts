import { getFormatters } from '@/components/formatters';
import type { Locale } from '@/lib/i18n/locale';
import type { GoalKey } from '../../../performance/types';
import type { AgentMessages } from '../../../messages';

// Goal values represented as rates rather than direct measurements.
const RATE_GOALS: readonly GoalKey[] = ['unanswered', 'failedChanges', 'dislikes', 'costSavings'];

/** Formats a metric value with the host locale and complete unit names. */
export function formatMetricValue(
  key: GoalKey,
  value: number | null,
  locale: Locale,
  messages: AgentMessages['performance'],
): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  const format = getFormatters(locale);
  if (key === 'waitTime' || key === 'totalTime' || key === 'dictation') {
    const seconds = format.number(value / 1000, 'decimal');
    return `${seconds} ${messages.units.seconds}`;
  }
  if (RATE_GOALS.includes(key)) {
    return format.percent(value * 100, 'percent');
  }
  if (key === 'costPerQuestion') {
    const amount = format.number(value, 'fixed2');
    return `${messages.units.costPrefix}${amount}`;
  }
  return format.number(value, 'decimal');
}

/** Formats percentage movement with the host's signed percentage style. */
export function formatPerformanceDelta(value: number, locale: Locale): string {
  return getFormatters(locale).percent(value, 'change');
}
