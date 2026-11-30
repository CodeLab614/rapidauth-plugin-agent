import { DICTATION_ENDPOINT } from './constants';

// Request payload accepted by the live dictation route.
export type DictationActionRequest =
  | { action: 'start' }
  | { action: 'chunk'; sessionId: string; seq: number; audio: string }
  | { action: 'finish' | 'cancel'; sessionId: string };

// Response payload fields used by live dictation actions.
export interface DictationActionResponse {
  ok?: unknown;
  code?: unknown;
  sessionId?: unknown;
  chunkMaxSeconds?: unknown;
  partial?: unknown;
  finals?: unknown;
  text?: unknown;
}

// Result of one live dictation API call.
export interface DictationActionResult {
  response: Response;
  body: DictationActionResponse;
}

/** Posts a live dictation action and parses its JSON response when available. */
export async function postDictationAction(
  fetchFn: typeof fetch,
  request: DictationActionRequest,
): Promise<DictationActionResult> {
  const response = await fetchFn(DICTATION_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  const body = (await response.json().catch(() => ({}))) as DictationActionResponse;
  return { response, body };
}
