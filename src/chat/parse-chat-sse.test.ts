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
  it('keeps the optional original action name on tool-status events', () => {
    expect(
      parseChatSseFrame(
        'event: tool-status\ndata: {"toolCallId":"t1","toolName":"users_list","actionName":"users.list","status":"done"}',
      ),
    ).toEqual({
      event: 'tool-status',
      data: { toolCallId: 't1', toolName: 'users_list', actionName: 'users.list', status: 'done' },
    });
  });

  it('parses all valid event types including confirmation-required, sensitive-output, and pending_confirmation status', () => {
    expect(
      parseChatSseFrame(
        'event: conversation\ndata:{"conversationId":"c1","title":"Hi","provider":"openai","model":"gpt-4.1"}',
      ),
    ).toEqual({
      event: 'conversation',
      data: {
        conversationId: 'c1',
        title: 'Hi',
        provider: 'openai',
        model: 'gpt-4.1',
      },
    });

    expect(
      parseChatSseFrame('event: text-delta\ndata: {\ndata: "delta": "Hello"\ndata: }'),
    ).toEqual({
      event: 'text-delta',
      data: { delta: 'Hello' },
    });

    expect(
      parseChatSseFrame(
        'event: tool-status\ndata: {"toolCallId":"t1","toolName":"users.delete","status":"pending_confirmation"}',
      ),
    ).toEqual({
      event: 'tool-status',
      data: {
        toolCallId: 't1',
        toolName: 'users.delete',
        status: 'pending_confirmation',
      },
    });

    expect(
      parseChatSseFrame(
        'event: confirmation-required\ndata: {"pendingActionId":"pa-1","toolCallId":"t1","actionName":"users.delete","input":{"userId":"u-1"},"expiresAt":"2026-11-29T12:15:00.000Z"}',
      ),
    ).toEqual({
      event: 'confirmation-required',
      data: {
        pendingActionId: 'pa-1',
        toolCallId: 't1',
        actionName: 'users.delete',
        input: { userId: 'u-1' },
        expiresAt: '2026-11-29T12:15:00.000Z',
      },
    });

    expect(
      parseChatSseFrame(
        'event: sensitive-output\ndata: {"toolCallId":"t2","actionName":"users.add","items":[{"key":"tempPassword","value":"Secret#1"}]}',
      ),
    ).toEqual({
      event: 'sensitive-output',
      data: {
        toolCallId: 't2',
        actionName: 'users.add',
        items: [{ key: 'tempPassword', value: 'Secret#1' }],
      },
    });

    expect(
      parseChatSseFrame('event: secure-card\ndata: {"toolCallId":"t3","card":"enableTwoFactor"}'),
    ).toEqual({ event: 'secure-card', data: { toolCallId: 't3', card: 'enableTwoFactor' } });

    expect(parseChatSseFrame('event: error\ndata: {"code":"INVALID_KEY"}')).toEqual({
      event: 'error',
      data: { code: 'INVALID_KEY' },
    });

    expect(
      parseChatSseFrame(
        `event: done\ndata: ${JSON.stringify({
          conversationId: 'c1',
          messageId: 'm1',
          telemetryTurnId: 'a'.repeat(32),
        })}`,
      ),
    ).toEqual({
      event: 'done',
      data: { conversationId: 'c1', messageId: 'm1', telemetryTurnId: 'a'.repeat(32) },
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
    expect(
      parseChatSseFrame('event: confirmation-required\ndata: {"pendingActionId":""}'),
    ).toBeNull();
    expect(
      parseChatSseFrame('event: sensitive-output\ndata: {"toolCallId":"t1","items":"bad"}'),
    ).toBeNull();
    expect(
      parseChatSseFrame('event: secure-card\ndata: {"toolCallId":"t3","card":"openVault"}'),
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
      '\nevent: confirmation-required\ndata: {"pendingActionId":"pa-1","toolCallId":"call-1","actionName":"users.delete","input":{"id":"1"},"expiresAt":"2026-11-29T12:15:00.000Z"}\n\n',
      'event: tool-status\ndata: {"toolCallId":"call-1","toolName":"list_users","status":"pending_confirmation"}\n\n',
      'event: sensitive-output\ndata: {"toolCallId":"call-2","actionName":"users.add","items":[{"key":"code","value":"1234"}]}\n\n',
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
        data: {
          toolCallId: 'call-1',
          toolName: 'list_users',
          status: 'running',
        },
      },
      {
        event: 'confirmation-required',
        data: {
          pendingActionId: 'pa-1',
          toolCallId: 'call-1',
          actionName: 'users.delete',
          input: { id: '1' },
          expiresAt: '2026-11-29T12:15:00.000Z',
        },
      },
      {
        event: 'tool-status',
        data: {
          toolCallId: 'call-1',
          toolName: 'list_users',
          status: 'pending_confirmation',
        },
      },
      {
        event: 'sensitive-output',
        data: {
          toolCallId: 'call-2',
          actionName: 'users.add',
          items: [{ key: 'code', value: '1234' }],
        },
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
