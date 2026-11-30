import { postDictationAction } from './post-dictation-action';

/** Finishes a live session and returns the phrase that closed at the end. */
export async function finishDictationSession(
  fetchFn: typeof fetch,
  sessionId: string,
): Promise<string[]> {
  const { response, body } = await postDictationAction(fetchFn, {
    action: 'finish',
    sessionId,
  });
  if (!response.ok || body.ok !== true || !Array.isArray(body.finals)) {
    throw new Error('LIVE_DICTATION_UNAVAILABLE');
  }
  return body.finals.filter((item): item is string => typeof item === 'string');
}
