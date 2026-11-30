/** Joins the original draft and live transcript parts while preserving deliberate newlines. */
export function composeDictationDraft(
  originalDraft: string,
  finals: string[],
  partial: string,
): string {
  const parts = [originalDraft, ...finals, partial]
    .map((part) =>
      part
        .replace(/[\t ]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .trim(),
    )
    .filter((part) => part.length > 0);
  return parts.join(' ');
}
