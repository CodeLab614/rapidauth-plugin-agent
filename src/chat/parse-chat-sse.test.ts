import { describe, expect, it } from 'vitest';
import { parseChatSseFrame, parseChatSseStream } from './parse-chat-sse';
import type { AgentChatSseEvent } from './parse-chat-sse';

function makeStream(chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
}

async function collectEvents(stream: ReadableStream<Uint8Array>): Promise<AgentChatSseEvent[]> {
  const events: AgentChatSseEvent[] = [];
  for await (const event of parseChatSseStream(stream)) {
    events.push(event);
  }
  return events;
}

describe('parseChatSseFrame', () => {
  it('parses all five valid event types including multiline data and no-space data prefixes', () => {
    expect(
      parseChatSseFrame(
        'event: conversation\ndata:{"conversationId":"c1","title":"Hi","provider":"openai","model":"gpt-4.1"}',
      ),
    ).toEqual({
      event: 'conversation',
      data: { conversationId: 'c1', title: 'Hi', provider: 'openai', model: 'gpt-4.1' },
    });

    expect(
      parseChatSseFrame('event: text-delta\ndata: {\ndata: "delta": "Hello"\ndata: }'),
    ).toEqual({
      event: 'text-delta',
      data: { delta: 'Hello' },
    });

    expect(
      parseChatSseFrame(
        'event: tool-status\ndata: {"toolCallId":"t1","toolName":"get_profile","status":"running"}',
      ),
    ).toEqual({
      event: 'tool-status',
      data: { toolCallId: 't1', toolName: 'get_profile', status: 'running' },
    });

    expect(parseChatSseFrame('event: error\ndata: {"code":"INVALID_KEY"}')).toEqual({
      event: 'error',
      data: { code: 'INVALID_KEY' },
    });

    expect(
      parseChatSseFrame('event: done\ndata: {"conversationId":"c1","messageId":"m1"}'),
    ).toEqual({
      event: 'done',
      data: { conversationId: 'c1', messageId: 'm1' },
    });
  });

  it('returns null for comments, missing fields, invalid JSON, unknown events, or invalid schemas', () => {
    expect(parseChatSseFrame('\n: keep-alive\nid: 42\nretry: 1000')).toBeNull();
    expect(parseChatSseFrame('event: text-delta')).toBeNull();
    expect(parseChatSseFrame('data: {"delta":"hi"}')).toBeNull();
    expect(parseChatSseFrame('event: text-delta\ndata: {broken')).toBeNull();
    expect(parseChatSseFrame('event: unknown\ndata: {"ok":true}')).toBeNull();
    expect(parseChatSseFrame('event: conversation\ndata: {"conversationId":""}')).toBeNull();
    expect(parseChatSseFrame('event: text-delta\ndata: {"delta":123}')).toBeNull();
    expect(
      parseChatSseFrame(
        'event: tool-status\ndata: {"toolCallId":"t1","toolName":"x","status":"unknown"}',
      ),
    ).toBeNull();
    expect(parseChatSseFrame('event: error\ndata: {"code":""}')).toBeNull();
    expect(parseChatSseFrame('event: done\ndata: {"conversationId":"c1"}')).toBeNull();
  });
});

describe('parseChatSseStream', () => {
  it('parses LF and CRLF frames split across arbitrary byte and UTF-8 chunk boundaries', async () => {
    const encoder = new TextEncoder();
    const emojiFrame = encoder.encode('event: text-delta\r\ndata: {"delta":"Hola 🚀"}\r\n\r\n');
    const splitIndex = emojiFrame.indexOf(0xf0) + 2;

    const stream = makeStream([
      ': ping\n\n',
      'event: conversa',
      'tion\ndata: {"conversationId":"conv-1","title":"Check","provider":"anthropic","model":"claude-sonnet-4-5"}\n',
      '\nevent: tool-status\r\ndata: {"toolCallId":"call-1","toolName":"list_users","status":"running"}\r\n\r',
      '\nevent: tool-status\ndata: {"toolCallId":"call-1","toolName":"list_users","status":"done"}\n\n',
      emojiFrame.slice(0, splitIndex),
      emojiFrame.slice(splitIndex),
      'event: error\ndata: {"code":"PROVIDER_UNAVAILABLE"}\n\n',
      'event: done\ndata: {"conversationId":"conv-1","messageId":"msg-2"}',
    ]);

    const events = await collectEvents(stream);

    expect(events).toEqual([
      {
        event: 'conversation',
        data: {
          conversationId: 'conv-1',
          title: 'Check',
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
        },
      },
      {
        event: 'tool-status',
        data: { toolCallId: 'call-1', toolName: 'list_users', status: 'running' },
      },
      {
        event: 'tool-status',
        data: { toolCallId: 'call-1', toolName: 'list_users', status: 'done' },
      },
      {
        event: 'text-delta',
        data: { delta: 'Hola 🚀' },
      },
      {
        event: 'error',
        data: { code: 'PROVIDER_UNAVAILABLE' },
      },
      {
        event: 'done',
        data: { conversationId: 'conv-1', messageId: 'msg-2' },
      },
    ]);
  });

  it('ignores malformed trailing frames and yields nothing for an empty stream', async () => {
    const emptyEvents = await collectEvents(makeStream([]));
    expect(emptyEvents).toEqual([]);

    const trailingMalformed = await collectEvents(
      makeStream(['event: unknown\ndata: {"a":1}\n\n', 'event: text-delta\ndata: invalid']),
    );
    expect(trailingMalformed).toEqual([]);
  });
});
