import { postDictationAction } from './post-dictation-action';

// Transcript updates returned by one successful chunk request.
export interface DictationChunkUpdate {
  partial: string;
  finals: string[];
}

/** Sends one ordered PCM16 chunk and validates the transcript update. */
export async function sendDictationChunk(
  fetchFn: typeof fetch,
  sessionId: string,
  seq: number,
  audio: string,
): Promise<DictationChunkUpdate> {
  const { response, body } = await postDictationAction(fetchFn, {
    action: 'chunk',
    sessionId,
    seq,
    audio,
  });
  if (
    !response.ok ||
    body.ok !== true ||
    typeof body.partial !== 'string' ||
    !Array.isArray(body.finals) ||
    !body.finals.every((item) => typeof item === 'string')
  ) {
    throw new Error('LIVE_DICTATION_UNAVAILABLE');
  }
  return {
    partial: body.partial,
    finals: body.finals.filter((item): item is string => typeof item === 'string'),
  };
}
