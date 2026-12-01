import type { AgentMessages } from '../messages';

// Values accepted when replacing named parts of a translated sentence.
export type MessageValues = Record<string, string | number | string[]>;

/** Resolves a translated message key and fills its named values. */
export function formatMessage(
  messages: AgentMessages,
  key: string,
  values: MessageValues = {},
): string {
  const value = key.split('.').reduce<unknown>((current, part) => {
    if (typeof current !== 'object' || current === null || !(part in current)) {
      return undefined;
    }
    return (current as Record<string, unknown>)[part];
  }, messages);
  if (typeof value !== 'string') {
    return key;
  }
  return value.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const replacement = values[name];
    return Array.isArray(replacement) ? replacement.join('; ') : String(replacement ?? '');
  });
}
