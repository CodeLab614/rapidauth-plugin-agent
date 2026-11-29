import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ActionDescriptor } from '@/lib/action-catalog/types';
import type { ChatSseEvent } from '../gateway/chat-stream';
import { formatSseEvent, POST } from './chat';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getSessionActionRole: vi.fn(),
  getRequestLocale: vi.fn(),
  reportError: vi.fn(),
  readGatewayConfig: vi.fn(),
  streamChatWithGateway: vi.fn(),
  getReadOnlyToolCatalog: vi.fn(),
  executeReadOnlyTool: vi.fn(),
  findUser: vi.fn(),
  findUniqueKey: vi.fn(),
  findFirstKey: vi.fn(),
  findFirstConversation: vi.fn(),
  createConversation: vi.fn(),
  updateConversation: vi.fn(),
  findManyMessages: vi.fn(),
  createMessage: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/action-catalog/get-session-action-role', () => ({
  getSessionActionRole: mocks.getSessionActionRole,
}));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: mocks.getRequestLocale }));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('../gateway/config', () => ({ readGatewayConfig: mocks.readGatewayConfig }));
vi.mock('../gateway/chat-stream', () => ({ streamChatWithGateway: mocks.streamChatWithGateway }));
vi.mock('../chat/read-only-tools', () => ({
  MAX_TOOL_ROUNDS: 5,
  getReadOnlyToolCatalog: mocks.getReadOnlyToolCatalog,
  executeReadOnlyTool: mocks.executeReadOnlyTool,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUser },
    agentProviderKey: { findUnique: mocks.findUniqueKey, findFirst: mocks.findFirstKey },
    agentConversation: {
      findFirst: mocks.findFirstConversation,
      create: mocks.createConversation,
      update: mocks.updateConversation,
    },
    agentMessage: { findMany: mocks.findManyMessages, create: mocks.createMessage },
  },
}));

const configuredGateway = {
  configured: true as const,
  config: {
    baseUrl: 'https://gateway.example.com',
    token: 'secret-gateway-token-1234',
    publicKeyPem: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
    keyFingerprint: 'a'.repeat(64),
  },
};

const stopFinish: ChatSseEvent = {
  event: 'finish',
  data: { finishReason: 'stop', usage: { inputTokens: 10, outputTokens: 5 } },
};

function makeRequest(body: unknown): Request {
  return new Request('https://app.example.com/api/extensions/agent/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function* yieldEvents(events: ChatSseEvent[]): AsyncGenerator<ChatSseEvent> {
  for (const event of events) {
    yield event;
  }
}

function parseSseFrames(text: string): { event: string; data: unknown }[] {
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

describe('api/chat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValue({ status: 'active', name: 'Ada Lovelace' });
    mocks.getSessionActionRole.mockResolvedValue('admin');
    mocks.getRequestLocale.mockResolvedValue('en');
    mocks.readGatewayConfig.mockReturnValue(configuredGateway);
    mocks.getReadOnlyToolCatalog.mockReturnValue({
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
    });
  });

  it('formats SSE frames with event name and JSON payload', () => {
    expect(formatSseEvent('text-delta', { delta: 'hi' })).toBe(
      'event: text-delta\ndata: {"delta":"hi"}\n\n',
    );
  });

  it('rejects unauthorized, inactive, invalid body, unconfigured gateway, missing conversation, missing key, and unexpected errors', async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    const unauth = await POST(makeRequest({ message: 'hi' }));
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get('Cache-Control')).toBe('private, no-store');

    mocks.findUser.mockResolvedValueOnce({ status: 'suspended', name: 'Ada' });
    expect((await POST(makeRequest({ message: 'hi' }))).status).toBe(403);

    mocks.getSessionActionRole.mockResolvedValueOnce(null);
    expect((await POST(makeRequest({ message: 'hi' }))).status).toBe(401);

    expect((await POST(makeRequest('{bad-json'))).status).toBe(400);
    expect((await POST(makeRequest({ message: '   ' }))).status).toBe(400);
    expect((await POST(makeRequest({ message: 'a'.repeat(8001) }))).status).toBe(400);

    mocks.readGatewayConfig.mockReturnValueOnce({
      configured: false,
      reason: 'missing',
      missing: ['AGENT_GATEWAY_URL'],
    });
    expect((await POST(makeRequest({ message: 'hi' }))).status).toBe(503);

    mocks.findFirstConversation.mockResolvedValueOnce(null);
    expect(
      (await POST(makeRequest({ conversationId: 'conv-missing', message: 'hi' }))).status,
    ).toBe(404);

    mocks.findUniqueKey.mockResolvedValueOnce(null);
    expect((await POST(makeRequest({ provider: 'anthropic', message: 'hi' }))).status).toBe(422);

    mocks.findFirstKey.mockResolvedValueOnce(null);
    expect((await POST(makeRequest({ message: 'hi' }))).status).toBe(422);

    mocks.findFirstKey.mockResolvedValueOnce({
      provider: 'unsupported-provider',
      encryptedKey: 'cipher',
      defaultModel: 'm-1',
    });
    expect((await POST(makeRequest({ message: 'hi' }))).status).toBe(422);

    mocks.getSession.mockRejectedValueOnce(new Error('auth crashed'));
    expect((await POST(makeRequest({ message: 'hi' }))).status).toBe(500);
    expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), { area: 'agent.chat' });
  });

  it('creates a new conversation using the latest saved key, streams deltas, and persists messages without leaking secrets', async () => {
    const longMessage = `  ${'x'.repeat(95)}  `;
    const expectedTitle = 'x'.repeat(80);
    mocks.findFirstKey.mockResolvedValue({
      provider: 'anthropic',
      encryptedKey: 'super-secret-encrypted-ciphertext==',
      defaultModel: 'claude-sonnet-4-5',
    });
    mocks.createConversation.mockResolvedValue({
      id: 'conv-new',
      title: expectedTitle,
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
    });
    mocks.createMessage
      .mockResolvedValueOnce({ id: 'msg-user-1' })
      .mockResolvedValueOnce({ id: 'msg-assistant-1' });
    mocks.updateConversation.mockResolvedValue({});
    mocks.getReadOnlyToolCatalog.mockReturnValueOnce({ definitions: [], byName: new Map() });
    mocks.streamChatWithGateway.mockReturnValueOnce(
      yieldEvents([
        { event: 'text-delta', data: { delta: 'Hello ' } },
        { event: 'text-delta', data: { delta: 'Ada' } },
        stopFinish,
      ]),
    );

    const response = await POST(makeRequest({ message: longMessage }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/event-stream; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');

    const rawText = await response.text();
    expect(rawText).not.toContain('super-secret-encrypted-ciphertext==');
    expect(rawText).not.toContain(configuredGateway.config.token);
    expect(parseSseFrames(rawText)).toEqual([
      {
        event: 'conversation',
        data: {
          conversationId: 'conv-new',
          title: expectedTitle,
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
        },
      },
      { event: 'text-delta', data: { delta: 'Hello ' } },
      { event: 'text-delta', data: { delta: 'Ada' } },
      { event: 'done', data: { conversationId: 'conv-new', messageId: 'msg-assistant-1' } },
    ]);
    expect(mocks.createMessage).toHaveBeenNthCalledWith(2, {
      data: {
        conversationId: 'conv-new',
        role: 'assistant',
        content: 'Hello Ada',
        toolTraceJson: null,
      },
      select: { id: true },
    });
    expect(mocks.streamChatWithGateway).toHaveBeenCalledWith(
      configuredGateway.config,
      expect.objectContaining({
        provider: 'anthropic',
        model: 'claude-sonnet-4-5',
        tools: undefined,
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('loads owned conversation history, executes multi-round read-only tools, and persists tool trace', async () => {
    mocks.findFirstConversation.mockResolvedValue({
      id: 'conv-existing',
      title: 'Existing thread',
      provider: 'openai',
      model: 'gpt-4.1',
    });
    mocks.findUniqueKey.mockResolvedValue({
      provider: 'openai',
      encryptedKey: 'cipher-openai',
      defaultModel: 'gpt-4o-mini',
    });
    mocks.findManyMessages.mockResolvedValue([
      { role: 'assistant', content: 'Previous reply' },
      { role: 'assistant', content: '' },
      { role: 'user', content: 'Previous question' },
    ]);
    mocks.createMessage
      .mockResolvedValueOnce({ id: 'msg-user-2' })
      .mockResolvedValueOnce({ id: 'msg-assistant-2' });
    mocks.updateConversation.mockResolvedValue({});
    mocks.executeReadOnlyTool
      .mockResolvedValueOnce({ ok: true, result: { total: 5 } })
      .mockResolvedValueOnce({ ok: false, result: { error: 'Unknown tool' } });

    const capturedTurns: unknown[] = [];
    mocks.streamChatWithGateway
      .mockImplementationOnce((_cfg: unknown, req: { messages: unknown[] }) => {
        capturedTurns.push([...req.messages]);
        return yieldEvents([
          { event: 'text-delta', data: { delta: 'Checking… ' } },
          { event: 'tool-call', data: { toolCallId: 'tc-1', toolName: 'users.list', input: {} } },
          { event: 'tool-call', data: { toolCallId: 'tc-2', toolName: 'unknown.tool', input: {} } },
          {
            event: 'finish',
            data: { finishReason: 'tool-calls', usage: { inputTokens: 20, outputTokens: 10 } },
          },
        ]);
      })
      .mockImplementationOnce((_cfg: unknown, req: { messages: unknown[] }) => {
        capturedTurns.push([...req.messages]);
        return yieldEvents([
          { event: 'text-delta', data: { delta: 'There are 5 users.' } },
          stopFinish,
        ]);
      });

    const response = await POST(
      makeRequest({ conversationId: 'conv-existing', message: 'Check users now' }),
    );

    expect(parseSseFrames(await response.text())).toEqual([
      {
        event: 'conversation',
        data: {
          conversationId: 'conv-existing',
          title: 'Existing thread',
          provider: 'openai',
          model: 'gpt-4.1',
        },
      },
      { event: 'text-delta', data: { delta: 'Checking… ' } },
      {
        event: 'tool-status',
        data: { toolCallId: 'tc-1', toolName: 'users.list', status: 'running' },
      },
      {
        event: 'tool-status',
        data: { toolCallId: 'tc-1', toolName: 'users.list', status: 'done' },
      },
      {
        event: 'tool-status',
        data: { toolCallId: 'tc-2', toolName: 'unknown.tool', status: 'running' },
      },
      {
        event: 'tool-status',
        data: { toolCallId: 'tc-2', toolName: 'unknown.tool', status: 'error' },
      },
      { event: 'text-delta', data: { delta: 'There are 5 users.' } },
      { event: 'done', data: { conversationId: 'conv-existing', messageId: 'msg-assistant-2' } },
    ]);
    expect(capturedTurns[0]).toEqual([
      { role: 'user', content: 'Previous question' },
      { role: 'assistant', content: 'Previous reply' },
      { role: 'user', content: 'Check users now' },
    ]);
    expect(capturedTurns[1]).toEqual([
      { role: 'user', content: 'Previous question' },
      { role: 'assistant', content: 'Previous reply' },
      { role: 'user', content: 'Check users now' },
      {
        role: 'assistant',
        content: 'Checking… ',
        toolCalls: [
          { toolCallId: 'tc-1', toolName: 'users.list', input: {} },
          { toolCallId: 'tc-2', toolName: 'unknown.tool', input: {} },
        ],
      },
      { role: 'tool', toolCallId: 'tc-1', toolName: 'users.list', result: { total: 5 } },
      {
        role: 'tool',
        toolCallId: 'tc-2',
        toolName: 'unknown.tool',
        result: { error: 'Unknown tool' },
      },
    ]);
    expect(mocks.createMessage).toHaveBeenNthCalledWith(2, {
      data: {
        conversationId: 'conv-existing',
        role: 'assistant',
        content: 'Checking… There are 5 users.',
        toolTraceJson: JSON.stringify([
          { toolCallId: 'tc-1', toolName: 'users.list', ok: true },
          { toolCallId: 'tc-2', toolName: 'unknown.tool', ok: false },
        ]),
      },
      select: { id: true },
    });
  });

  it('supports explicit provider/model overrides and fallback resolution when conversation key is missing or legacy', async () => {
    mocks.findManyMessages.mockResolvedValue([]);
    mocks.createMessage.mockResolvedValue({ id: 'msg-x' });
    mocks.updateConversation.mockResolvedValue({});

    mocks.findFirstConversation.mockResolvedValueOnce({
      id: 'conv-2',
      title: 'Fallback thread',
      provider: 'google',
      model: 'gemini-2.5-pro',
    });
    mocks.findUniqueKey.mockResolvedValueOnce(null);
    mocks.findFirstKey.mockResolvedValueOnce({
      provider: 'openrouter',
      encryptedKey: 'cipher-or',
      defaultModel: 'openrouter/auto',
    });
    mocks.streamChatWithGateway.mockReturnValueOnce(yieldEvents([stopFinish]));
    const fallbackRes = await POST(
      makeRequest({ conversationId: 'conv-2', message: 'Hi', model: 'custom-model' }),
    );
    expect(parseSseFrames(await fallbackRes.text())[0]).toEqual({
      event: 'conversation',
      data: {
        conversationId: 'conv-2',
        title: 'Fallback thread',
        provider: 'openrouter',
        model: 'custom-model',
      },
    });

    mocks.findUniqueKey.mockResolvedValueOnce({
      provider: 'anthropic',
      encryptedKey: 'cipher-ant',
      defaultModel: 'claude-sonnet-4-5',
    });
    mocks.createConversation.mockResolvedValueOnce({
      id: 'conv-3',
      title: 'Explicit provider',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
    });
    mocks.streamChatWithGateway.mockReturnValueOnce(yieldEvents([stopFinish]));
    const explicitRes = await POST(
      makeRequest({ provider: 'anthropic', message: 'Explicit provider' }),
    );
    expect(parseSseFrames(await explicitRes.text())[0]).toEqual({
      event: 'conversation',
      data: {
        conversationId: 'conv-3',
        title: 'Explicit provider',
        provider: 'anthropic',
        model: 'claude-sonnet-4-5',
      },
    });

    mocks.findFirstConversation.mockResolvedValueOnce({
      id: 'conv-legacy',
      title: 'Legacy provider',
      provider: 'legacy-unknown',
      model: 'legacy-model',
    });
    mocks.findFirstKey.mockResolvedValueOnce({
      provider: 'openai',
      encryptedKey: 'cipher-openai',
      defaultModel: 'gpt-4.1',
    });
    mocks.streamChatWithGateway.mockReturnValueOnce(yieldEvents([stopFinish]));
    const legacyRes = await POST(makeRequest({ conversationId: 'conv-legacy', message: 'Hi' }));
    expect(parseSseFrames(await legacyRes.text())[0]).toEqual({
      event: 'conversation',
      data: {
        conversationId: 'conv-legacy',
        title: 'Legacy provider',
        provider: 'openai',
        model: 'gpt-4.1',
      },
    });
  });

  it('emits error event on gateway stream error or unexpected stream failure without emitting done', async () => {
    mocks.findFirstKey.mockResolvedValue({
      provider: 'anthropic',
      encryptedKey: 'cipher',
      defaultModel: 'claude-sonnet-4-5',
    });
    mocks.createConversation.mockResolvedValue({
      id: 'conv-err',
      title: 'Fail',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
    });
    mocks.createMessage.mockResolvedValue({ id: 'msg-u' });
    mocks.streamChatWithGateway.mockReturnValueOnce(
      yieldEvents([{ event: 'error', data: { code: 'INVALID_KEY', message: 'Key rejected' } }]),
    );

    const gatewayErrRes = await POST(makeRequest({ message: 'Fail' }));
    expect(parseSseFrames(await gatewayErrRes.text())).toEqual([
      {
        event: 'conversation',
        data: {
          conversationId: 'conv-err',
          title: 'Fail',
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
        },
      },
      { event: 'error', data: { code: 'INVALID_KEY' } },
    ]);
    expect(mocks.createMessage).toHaveBeenCalledTimes(1);

    mocks.createMessage
      .mockResolvedValueOnce({ id: 'msg-u-2' })
      .mockRejectedValueOnce(new Error('db write failed'));
    mocks.streamChatWithGateway.mockReturnValueOnce(
      yieldEvents([{ event: 'text-delta', data: { delta: 'partial' } }, stopFinish]),
    );

    const unexpectedErrRes = await POST(makeRequest({ message: 'Fail' }));
    expect(parseSseFrames(await unexpectedErrRes.text())).toEqual([
      {
        event: 'conversation',
        data: {
          conversationId: 'conv-err',
          title: 'Fail',
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
        },
      },
      { event: 'text-delta', data: { delta: 'partial' } },
      { event: 'error', data: { code: 'PROVIDER_UNAVAILABLE' } },
    ]);
    expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), {
      area: 'agent.chat.stream',
    });
  });
});
