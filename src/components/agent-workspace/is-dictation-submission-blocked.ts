/** Tells whether submitting the composer could omit text currently being dictated. */
export function isDictationSubmissionBlocked(
  isDictating: boolean,
  liveDraft: string | null,
): boolean {
  return isDictating || liveDraft !== null;
}
