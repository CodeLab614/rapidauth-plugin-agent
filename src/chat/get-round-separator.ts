// Blank line placed between the texts the model writes before and after using tools.
const ROUND_SEPARATOR = '\n\n';

/**
 * Returns the separator to put before the first text of a new tool round, so
 * "Let me look." and "Done." do not end up glued as "Let me look.Done.".
 * Returns an empty string inside a round or when the answer is still empty.
 */
export function getRoundSeparator(assistantText: string, roundText: string): string {
  if (roundText.length > 0 || assistantText.trim().length === 0 || /\s$/.test(assistantText)) {
    return '';
  }
  return ROUND_SEPARATOR;
}
