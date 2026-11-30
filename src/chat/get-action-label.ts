import type { Locale } from '@/lib/i18n/locale';
import { agentMessages } from '../messages';

// Splits camelCase boundaries and separators so a name reads as plain words.
const WORD_BOUNDARY = /([a-z0-9])([A-Z])|[._\s-]+/g;

/**
 * Turns an action or tool name into lowercase words (`monitor.speedSummary`
 * becomes `speed summary`), dropping the leading section of dotted action names.
 */
export function humanizeActionName(name: string): string {
  const parts = name.split('.');
  const base = parts.length > 1 ? parts.slice(1).join('.') : name;
  return base
    .replace(WORD_BOUNDARY, (_match, lower: string | undefined, upper: string | undefined) =>
      lower === undefined ? ' ' : `${lower} ${upper}`,
    )
    .trim()
    .toLowerCase();
}

/**
 * Converts a dotted action name into its camelCase catalog key
 * (`users.resetPassword` becomes `usersResetPassword`).
 */
export function toLabelKey(name: string): string {
  return name
    .split('.')
    .map((part, index) => (index === 0 ? part : `${part.charAt(0).toUpperCase()}${part.slice(1)}`))
    .join('');
}

/**
 * Returns the readable label of an action in the user's language. Known core
 * actions come from the `actionLabels` catalog; anything else (new core actions,
 * other plugins, traces saved without an action name) falls back to a humanized
 * name. Prefer the original action name and fall back to the provider-safe tool name.
 */
export function getActionLabel(
  locale: Locale,
  actionName: string | undefined,
  toolName?: string,
): string {
  const labels: Record<string, string> = agentMessages[locale].actionLabels;
  const name = actionName ?? toolName ?? '';
  const known = labels[toLabelKey(name)];
  return known ?? humanizeActionName(name);
}
