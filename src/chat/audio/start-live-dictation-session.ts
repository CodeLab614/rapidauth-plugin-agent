import { postDictationAction } from './post-dictation-action';

// Live gateway session details needed to start streaming chunks.
export interface LiveDictationSession {
  sessionId: string;
  chunkMaxSeconds: number;
}

/** Starts a live session, returning null when the route or gateway is unavailable. */
export async function startLiveDictationSession(
  fetchFn: typeof fetch,
): Promise<LiveDictationSession | null> {
  try {
    const { response, body } = await postDictationAction(fetchFn, { action: 'start' });
    if (
      response.ok &&
      body.ok === true &&
      typeof body.sessionId === 'string' &&
      typeof body.chunkMaxSeconds === 'number'
    ) {
      return { sessionId: body.sessionId, chunkMaxSeconds: body.chunkMaxSeconds };
    }
  } catch {
    return null;
  }
  return null;
}
