import { describe, expect, it, vi } from 'vitest';
import { streamChatWithGateway } from './chat-stream';
import type { ChatSseEvent, ChatStreamRequest } from './chat-stream';
import type { GatewayConfig } from './config';

const config: GatewayConfig = {
  baseUrl: 'https://gateway.example.com',
  token: 'super-secret-gateway-bearer-token-1234',
  publicKeyPem: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
  keyFingerprint: 'a'.repeat(64),
};

const baseRequest: ChatStreamRequest = {
  provider: 'anthropic',
  encryptedKey: 'ZW5jcnlwdGVkLXNlY3JldC1rZXktY2lwaGVydGV4dA==',
  model: 'claude-sonnet-4-5',
  system: 'You are a helpful read-only assistant.',
  systemContext: 'Current user role: user.',
  messages: [{ role: 'user', content: 'How many users exist?' }],
  tools: [
    {
      name: 'users.list',
      description: 'Lists users.',
      inputSchema: { type: 'object', properties: {} },
    },
  ],
};

function createChunkedStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

async function collectEvents(stream: AsyncGenerator<ChatSseEvent>): Promise<ChatSseEvent[]> {
  const events: ChatSseEvent[] = [];
  for await (const event of stream) {
    events.push(event);
  }
  return events;
}

describe('gateway/chat-stream', () => {
  it('posts to /v1/chat/stream with Bearer auth and parses chunked UTF-8 SSE frames', async () => {
    const encoder = new TextEncoder();
    const rawPayload = [
      ': keep-alive comment\n\n',
      'event: text-delta\n',
      'data: {"delta":"Hola "}\n\n',
      'event: text-delta\r\n',
      'data: {"delta":"mundo 🌍"}\r\n\r\n',
      'event: tool-call\n',
      'data:{"toolCallId":"tc-1","toolName":"users.list","input":{"limit":10}}\n\n',
      'event: finish\n',
      'data: {"finishReason":"tool-calls","usage":{"inputTokens":42,"outputTokens":18}}\n\n',
    ].join('');
    const fullBytes = encoder.encode(rawPayload);
    // Split mid-frame and mid-multibyte UTF-8 emoji to verify arbitrary chunk boundary handling.
    const chunks = [
      fullBytes.slice(0, 31),
      fullBytes.slice(31, 68),
      fullBytes.slice(68, 70),
      fullBytes.slice(70, 120),
      fullBytes.slice(120),
    ];

    const abortController = new AbortController();
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(createChunkedStream(chunks), {
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      }),
    );

    const events = await collectEvents(
      streamChatWithGateway(config, baseRequest, {
        fetchFn,
        signal: abortController.signal,
      }),
    );

    expect(events).toEqual([
      { event: 'text-delta', data: { delta: 'Hola ' } },
      { event: 'text-delta', data: { delta: 'mundo 🌍' } },
      {
        event: 'tool-call',
        data: {
          toolCallId: 'tc-1',
          toolName: 'users.list',
          input: { limit: 10 },
        },
      },
      {
        event: 'finish',
        data: {
          finishReason: 'tool-calls',
          usage: { inputTokens: 42, outputTokens: 18 },
        },
      },
    ]);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://gateway.example.com/v1/chat/stream');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
      accept: 'text/event-stream',
    });
    expect(init?.body).toBe(JSON.stringify(baseRequest));
    expect(init?.signal).toBe(abortController.signal);
  });

  it('parses trailing unterminated frames, multi-line data fields, and ignores unknown or invalid frames', async () => {
    const encoder = new TextEncoder();
    const rawPayload = [
      'event: unknown-event\ndata: {"foo":"bar"}\n\n',
      'event: text-delta\ndata: not-json\n\n',
      'event: text-delta\ndata: {"wrong":1}\n\n',
      'event: tool-call\ndata: {"toolCallId":""}\n\n',
      'event: finish\ndata: {"finishReason":"bogus"}\n\n',
      'event: error\ndata: {"code":"UNKNOWN","message":"bad"}\n\n',
      'data: {"delta":"missing-event"}\n\n',
      'event: text-delta\nignored-line\n\n',
      `event: error\ndata: {\ndata: "code":"PROVIDER_UNAVAILABLE",\ndata: "message":"failed with ${config.token} and ${baseRequest.encryptedKey}"\ndata: }\n\n`,
      'event: text-delta\ndata: {"delta":"trailing"}',
    ].join('');

    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(createChunkedStream([encoder.encode(rawPayload)]), {
        status: 200,
      }),
    );

    const events = await collectEvents(streamChatWithGateway(config, baseRequest, { fetchFn }));

    expect(events).toEqual([
      {
        event: 'error',
        data: {
          code: 'PROVIDER_UNAVAILABLE',
          message: 'failed with [redacted] and [redacted]',
        },
      },
      { event: 'text-delta', data: { delta: 'trailing' } },
    ]);
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain(config.token);
    expect(serialized).not.toContain(baseRequest.encryptedKey);
  });

  it('ignores invalid trailing frame without erroring', async () => {
    const encoder = new TextEncoder();
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(createChunkedStream([encoder.encode('event: text-delta\ndata: {bad')]), {
        status: 200,
      }),
    );

    const events = await collectEvents(streamChatWithGateway(config, baseRequest, { fetchFn }));
    expect(events).toEqual([]);
  });

  it('accepts optional telemetry context and the gateway timing and usage extensions', async () => {
    const request: ChatStreamRequest = {
      ...baseRequest,
      telemetry: {
        turnId: 'd'.repeat(32),
        sessionId: 'conversation-1',
        userId: 'e'.repeat(64),
        pluginVersion: '0.8.0',
        locale: 'en',
        round: 2,
      },
    };
    const encoder = new TextEncoder();
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          createChunkedStream([
            encoder.encode(
              'event: finish\ndata: {"finishReason":"stop","usage":{"inputTokens":10,"outputTokens":5,"cachedInputTokens":2,"cacheWriteTokens":4,"reasoningTokens":3},"timings":{"firstTokenMs":90,"totalMs":240}}\n\n',
            ),
          ]),
          { status: 200 },
        ),
      );

    expect(await collectEvents(streamChatWithGateway(config, request, { fetchFn }))).toEqual([
      {
        event: 'finish',
        data: {
          finishReason: 'stop',
          usage: {
            inputTokens: 10,
            outputTokens: 5,
            cachedInputTokens: 2,
            cacheWriteTokens: 4,
            reasoningTokens: 3,
          },
          timings: { firstTokenMs: 90, totalMs: 240 },
        },
      },
    ]);
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body)).telemetry).toEqual(request.telemetry);
  });

  it('maps structured non-200 gateway error responses without exposing secrets', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          code: 'INVALID_KEY',
          message: `Key rejected ${config.token} ${baseRequest.encryptedKey}`,
        }),
        { status: 422, headers: { 'content-type': 'application/json' } },
      ),
    );

    const events = await collectEvents(streamChatWithGateway(config, baseRequest, { fetchFn }));

    expect(events).toEqual([
      {
        event: 'error',
        data: {
          code: 'INVALID_KEY',
          message: 'Key rejected [redacted] [redacted]',
        },
      },
    ]);
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain(config.token);
    expect(serialized).not.toContain(baseRequest.encryptedKey);

    const cleanErrorFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          code: 'UNAUTHORIZED',
          message: 'Invalid bearer token',
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      ),
    );
    expect(
      await collectEvents(
        streamChatWithGateway({ ...config, token: '' }, baseRequest, {
          fetchFn: cleanErrorFetch,
        }),
      ),
    ).toEqual([
      {
        event: 'error',
        data: {
          code: 'UNAUTHORIZED',
          message: 'Invalid bearer token',
        },
      },
    ]);
  });

  it('yields GATEWAY_UNREACHABLE on non-200 non-JSON, non-matching error schema, fetch rejection, empty body, or stream read failure', async () => {
    const nonJsonFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>502</html>', { status: 502 }));
    expect(
      await collectEvents(streamChatWithGateway(config, baseRequest, { fetchFn: nonJsonFetch })),
    ).toEqual([
      {
        event: 'error',
        data: {
          code: 'GATEWAY_UNREACHABLE',
          message: 'Gateway request failed',
        },
      },
    ]);

    const invalidErrorSchemaFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: false, code: 'OTHER' }), {
        status: 500,
      }),
    );
    expect(
      await collectEvents(
        streamChatWithGateway(config, baseRequest, {
          fetchFn: invalidErrorSchemaFetch,
        }),
      ),
    ).toEqual([
      {
        event: 'error',
        data: {
          code: 'GATEWAY_UNREACHABLE',
          message: 'Gateway request failed',
        },
      },
    ]);

    const rejectedFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error(`connect failed ${config.token}`));
    const networkEvents = await collectEvents(
      streamChatWithGateway(config, baseRequest, { fetchFn: rejectedFetch }),
    );
    expect(networkEvents).toEqual([
      {
        event: 'error',
        data: {
          code: 'GATEWAY_UNREACHABLE',
          message: 'Gateway request failed',
        },
      },
    ]);
    expect(JSON.stringify(networkEvents)).not.toContain(config.token);

    const emptyBodyFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 200 }));
    expect(
      await collectEvents(streamChatWithGateway(config, baseRequest, { fetchFn: emptyBodyFetch })),
    ).toEqual([
      {
        event: 'error',
        data: {
          code: 'GATEWAY_UNREACHABLE',
          message: 'Gateway response stream was empty',
        },
      },
    ]);

    const failingStream = new ReadableStream<Uint8Array>({
      pull() {
        throw new Error(`stream broke ${baseRequest.encryptedKey}`);
      },
    });
    const brokenStreamFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(failingStream, { status: 200 }));
    const brokenEvents = await collectEvents(
      streamChatWithGateway(config, baseRequest, {
        fetchFn: brokenStreamFetch,
      }),
    );
    expect(brokenEvents).toEqual([
      {
        event: 'error',
        data: {
          code: 'GATEWAY_UNREACHABLE',
          message: 'Gateway stream interrupted',
        },
      },
    ]);
    expect(JSON.stringify(brokenEvents)).not.toContain(baseRequest.encryptedKey);
  });

  it('uses global fetch when no fetchFn override is passed', async () => {
    const originalFetch = globalThis.fetch;
    const encoder = new TextEncoder();
    const mockedGlobalFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          createChunkedStream([
            encoder.encode(
              'event: finish\ndata: {"finishReason":"stop","usage":{"inputTokens":1,"outputTokens":2}}\n\n',
            ),
          ]),
          { status: 200 },
        ),
      );
    globalThis.fetch = mockedGlobalFetch;

    try {
      const events = await collectEvents(streamChatWithGateway(config, baseRequest));
      expect(events).toEqual([
        {
          event: 'finish',
          data: {
            finishReason: 'stop',
            usage: { inputTokens: 1, outputTokens: 2 },
          },
        },
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
