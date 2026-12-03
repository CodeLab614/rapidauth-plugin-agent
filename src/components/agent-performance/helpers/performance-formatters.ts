import { getFormatters } from '@/components/formatters';
import type { Locale } from '@/lib/i18n/locale';
import type { GoalKey } from '../../../performance/types';
import type { AgentMessages } from '../../../messages';

// Goal values represented as rates rather than direct measurements.
const RATE_GOALS: readonly GoalKey[] = ['unanswered', 'failedChanges', 'dislikes', 'costSavings'];

// Fixed report targets, stored as numbers so the host formatter supplies locale-specific digits.
const TARGET_VALUES: Partial<Record<GoalKey, { value: number; unit: 'seconds' | 'percent' }>> = {
  waitTime: { value: 2, unit: 'seconds' },
  totalTime: { value: 10, unit: 'seconds' },
  unanswered: { value: 2, unit: 'percent' },
  failedChanges: { value: 2, unit: 'percent' },
  dislikes: { value: 10, unit: 'percent' },
  dictation: { value: 0.3, unit: 'seconds' },
  costSavings: { value: 50, unit: 'percent' },
};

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
    return format.milliseconds(value);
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

/** Formats the numeric part of a fixed goal target with the host's locale-aware formatter. */
export function formatPerformanceTarget(key: GoalKey, locale: Locale): string {
  const target = TARGET_VALUES[key];
  if (!target) {
    return '';
  }
  const formatters = getFormatters(locale);
  if (target.unit === 'percent') {
    return formatters.percent(target.value, 'percentWhole');
  }
  return formatters.milliseconds(target.value * 1000);
}
