import type { ChatSseEvent } from '../gateway/chat-stream';

// Finish event that ends a mocked gateway stream normally.
export const stopFinish: ChatSseEvent = {
  event: 'finish',
  data: { finishReason: 'stop', usage: { inputTokens: 10, outputTokens: 5 } },
};

/** Builds a JSON POST request for the chat route. */
export function makeRequest(body: unknown): Request {
  return new Request('https://app.example.com/api/extensions/agent/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** Yields the given gateway events as an async stream. */
export async function* yieldEvents(events: ChatSseEvent[]): AsyncGenerator<ChatSseEvent> {
  for (const event of events) {
    yield event;
  }
}

/** Parses an SSE response body into event and data pairs. */
export function parseSseFrames(text: string): { event: string; data: unknown }[] {
  return text
    .trim()
    .split('\n\n')
    .filter((frame) => frame.length > 0)
    .map((frame) => {
      const [eventLine, dataLine] = frame.split('\n');
      return {
        event: eventLine.replace(/^event:\s*/, ''),
        data: JSON.parse(dataLine.replace(/^data:\s*/, '')),
      };
    });
}
