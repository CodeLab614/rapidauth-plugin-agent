import { z } from 'zod';
import type { ActionDescriptor } from '@/lib/action-catalog/types';
import type { ToolCallOutcome } from '../chat/action-tools';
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

/** Builds a chat request advertising support for performance telemetry. */
export function makePerformanceChatRequest(message: string): Request {
  return makeRequest({ message, gatewayFeatures: { feedback: true, performance: true } });
}

/** Yields the given gateway events as an async stream. */
export async function* yieldEvents(events: ChatSseEvent[]): AsyncGenerator<ChatSseEvent> {
  for (const event of events) {
    yield event;
  }
}

/** Builds a model tool-call event for chat route tests. */
export function makeToolCallEvent(toolCallId: string, toolName: string): ChatSseEvent {
  return { event: 'tool-call', data: { toolCallId, toolName, input: {} } };
}

/** Builds the safe result returned when a chat route refuses a tool call. */
export function makeToolNotAllowedOutcome(): ToolCallOutcome {
  return {
    kind: 'executed',
    ok: false,
    result: { error: 'Tool not allowed' },
    sensitiveOutputs: [],
  };
}

/** Captures request history while yielding model tool calls in the first round. */
export function captureToolCallRounds<TRequest extends { messages: unknown[] }>(
  requests: TRequest[],
  firstRoundCalls: ChatSseEvent[],
): (_config: unknown, request: TRequest) => AsyncGenerator<ChatSseEvent> {
  let round = 0;
  return (_config, request) => {
    requests.push({ ...request, messages: [...request.messages] });
    round += 1;
    return yieldEvents(round === 1 ? firstRoundCalls : [stopFinish]);
  };
}

/** Returns the turn event from a batch of telemetry test events. */
export function findTelemetryTurnEvent<TEvent extends { type: string }>(
  events: readonly TEvent[],
): TEvent | undefined {
  return events.find((event) => event.type === 'turn');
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

// Gateway configuration that reads as ready in route tests.
export const configuredGateway = {
  configured: true as const,
  config: {
    baseUrl: 'https://gateway.example.com',
    token: 'secret-gateway-token-1234',
    publicKeyPem: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
    keyFingerprint: 'a'.repeat(64),
  },
};

/** Builds a tool catalog with the single read action `users.list`. */
export function makeUsersListCatalog() {
  return {
    definitions: [
      {
        name: 'users.list',
        description: 'Lists users.',
        inputSchema: { type: 'object', properties: {} },
      },
    ],
    byName: new Map<string, ActionDescriptor>([
      [
        'users.list',
        {
          name: 'users.list',
          description: 'Lists users.',
          schema: z.object({}),
          roles: ['admin'],
          effect: 'read',
          confirmation: false,
          sensitive: { input: [], output: [] },
          run: async () => ({ total: 5 }),
        },
      ],
    ]),
  };
}

// Saved Anthropic provider key row (ciphertext only) returned by route test mocks.
export const anthropicKeyRow = {
  provider: 'anthropic',
  encryptedKey: 'cipher',
  defaultModel: 'claude-sonnet-4-5',
};

/** Builds the conversation row a route test creates, with the Anthropic defaults. */
export function makeConversationRow(id: string) {
  return { id, title: 'Chat', provider: 'anthropic', model: 'claude-sonnet-4-5' };
}
