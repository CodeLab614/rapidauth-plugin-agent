import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionDescriptor } from '@/lib/action-catalog/types';
import {
  anthropicKeyRow,
  configuredGateway,
  makeConversationRow,
  makeRequest,
  makePerformanceChatRequest,
  makeToolCallEvent,
  makeToolNotAllowedOutcome,
  captureToolCallRounds,
  findTelemetryTurnEvent,
  makeUsersListCatalog,
  parseSseFrames,
  expectPromptCacheCompatibility,
  expectConfirmationToolHistory,
  stopFinish,
  yieldEvents,
} from '../testing/chat-sse';
import { POST } from './chat';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getSessionActionRole: vi.fn(),
  getRequestLocale: vi.fn(),
  reportError: vi.fn(),
  readGatewayConfig: vi.fn(),
  streamChatWithGateway: vi.fn(),
  getAgentToolCatalog: vi.fn(),
  prepareOrExecuteToolCall: vi.fn(),
  findUser: vi.fn(),
  findFirstAccount: vi.fn(),
  findUniqueKey: vi.fn(),
  findFirstKey: vi.fn(),
  findFirstConversation: vi.fn(),
  createConversation: vi.fn(),
  updateConversation: vi.fn(),
  findManyMessages: vi.fn(),
  createMessage: vi.fn(),
  deleteManyPendingActions: vi.fn(),
  createPendingAction: vi.fn(),
  findManyExpiredActions: vi.fn(),
  sendTelemetryEvents: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/action-catalog/get-session-action-role', () => ({
  getSessionActionRole: mocks.getSessionActionRole,
}));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: mocks.getRequestLocale }));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('../gateway/config', () => ({ readGatewayConfig: mocks.readGatewayConfig }));
vi.mock('../gateway/telemetry', () => ({ sendTelemetryEvents: mocks.sendTelemetryEvents }));
vi.mock('../gateway/chat-stream', () => ({ streamChatWithGateway: mocks.streamChatWithGateway }));
vi.mock('../chat/read-only-tools', () => ({ MAX_TOOL_ROUNDS: 5 }));
vi.mock('../chat/action-tools', () => ({
  PENDING_ACTION_TTL_MS: 15 * 60 * 1000,
  getAgentToolCatalog: mocks.getAgentToolCatalog,
  prepareOrExecuteToolCall: mocks.prepareOrExecuteToolCall,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUser },
    account: { findFirst: mocks.findFirstAccount },
    agentProviderKey: { findUnique: mocks.findUniqueKey, findFirst: mocks.findFirstKey },
    agentConversation: {
      findFirst: mocks.findFirstConversation,
      create: mocks.createConversation,
      update: mocks.updateConversation,
    },
    agentMessage: { findMany: mocks.findManyMessages, create: mocks.createMessage },
    agentPendingAction: {
      deleteMany: mocks.deleteManyPendingActions,
      create: mocks.createPendingAction,
      findMany: mocks.findManyExpiredActions,
    },
  },
}));

describe('api/chat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValue({ status: 'active', name: 'Ada Lovelace', locale: 'en' });
    mocks.findFirstAccount.mockResolvedValue({ id: 'acc-1' });
    mocks.getSessionActionRole.mockResolvedValue('admin');
    mocks.getRequestLocale.mockResolvedValue('en');
    mocks.readGatewayConfig.mockReturnValue(configuredGateway);
    mocks.deleteManyPendingActions.mockResolvedValue({ count: 0 });
    mocks.findManyExpiredActions.mockResolvedValue([]);
    mocks.getAgentToolCatalog.mockReturnValue(makeUsersListCatalog());
  });

  it('formats SSE frames and rejects invalid auth, payload, config, conversation, key, and unexpected errors', async () => {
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

  it('creates a new conversation using the latest saved key and streams deltas without leaking secrets', async () => {
    mocks.findUser.mockResolvedValue({ status: 'active', name: 'Ada Lovelace', locale: 'es' });
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1', role: 'admin' } });
    mocks.getSessionActionRole.mockResolvedValue('user');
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
    mocks.getAgentToolCatalog.mockReturnValueOnce({ definitions: [], byName: new Map() });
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
      { event: 'done', data: expect.any(Object) },
    ]);
    expect(rawText).toMatch(/"telemetryTurnId":"[a-f0-9]{32}"/);
    const [, gatewayRequest] = mocks.streamChatWithGateway.mock.calls[0];
    expect(gatewayRequest.system).toContain('Always reply in Spanish');
    expect(gatewayRequest.telemetry).toEqual({
      turnId: expect.stringMatching(/^[a-f0-9]{32}$/),
      sessionId: 'conv-new',
      userId: expect.stringMatching(/^[a-f0-9]{64}$/),
      pluginVersion: '0.10.0',
      locale: 'es',
      round: 0,
    });
    expect(gatewayRequest.system).toContain('Their account role is admin');
    expect(gatewayRequest).not.toHaveProperty('systemContext');
  });

  it('sends split prompts only to cache-capable gateways and preserves tool order for older gateways', async () => {
    mocks.findFirstKey.mockResolvedValue(anthropicKeyRow);
    mocks.createConversation
      .mockResolvedValueOnce(makeConversationRow('conv-cache'))
      .mockResolvedValueOnce(makeConversationRow('conv-legacy'));
    mocks.createMessage.mockResolvedValue({ id: 'msg-cache' });
    mocks.updateConversation.mockResolvedValue({});
    mocks.getAgentToolCatalog.mockReturnValue({
      definitions: [
        { name: 'users_list', description: 'Lists users.', inputSchema: { type: 'object' } },
        { name: 'users_add', description: 'Adds a user.', inputSchema: { type: 'object' } },
      ],
      byName: new Map(),
    });
    mocks.streamChatWithGateway.mockReturnValue(yieldEvents([stopFinish]));

    await expectPromptCacheCompatibility(
      (body) => POST(makeRequest(body)),
      () => mocks.streamChatWithGateway.mock.calls.map(([, request]) => request),
    );
  });

  it('gates confirmation-required actions, isolates sensitive outputs to browser SSE, and handles tool errors', async () => {
    const pendingExpires = new Date('2026-11-29T12:15:00.000Z');
    mocks.findFirstConversation.mockResolvedValue({
      id: 'conv-existing',
      title: 'Actions thread',
      provider: 'openai',
      model: 'gpt-4.1',
    });
    mocks.findUniqueKey.mockResolvedValue({
      provider: 'openai',
      encryptedKey: 'cipher-openai',
      defaultModel: 'gpt-4o-mini',
    });
    const knownDelete = { name: 'users.delete' } as ActionDescriptor;
    mocks.getAgentToolCatalog.mockReturnValueOnce({
      definitions: [],
      byName: new Map([['users.delete', knownDelete]]),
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
    mocks.createPendingAction.mockResolvedValue({ id: 'pa-1', expiresAt: pendingExpires });
    mocks.findManyExpiredActions.mockResolvedValueOnce([
      {
        telemetryTurnId: null,
        conversationId: 'conv-old',
        toolCallId: 'tc-old',
        actionName: 'users.delete',
      },
      {
        telemetryTurnId: 'f'.repeat(32),
        conversationId: 'conv-old',
        toolCallId: 'tc-expired',
        actionName: 'users.delete',
      },
    ]);
    mocks.prepareOrExecuteToolCall
      .mockResolvedValueOnce({
        kind: 'confirmation_required',
        actionName: 'users.delete',
        description: 'Delete user',
        validatedInput: { userId: 'u-9' },
      })
      .mockResolvedValueOnce({
        kind: 'executed',
        ok: true,
        result: { response: 'success', data: { userId: 'u-2' } },
        sensitiveOutputs: [{ key: 'tempPassword', value: 'Secret#Pass99' }],
      })
      .mockResolvedValueOnce({
        kind: 'executed',
        ok: false,
        result: { error: 'Tool not allowed' },
        sensitiveOutputs: [],
      })
      .mockResolvedValueOnce({
        kind: 'executed',
        ok: false,
        result: { error: 'Invalid tool input' },
        sensitiveOutputs: [],
      })
      .mockResolvedValueOnce({
        kind: 'executed',
        ok: false,
        result: 'Tool execution failed',
        sensitiveOutputs: [],
      })
      .mockResolvedValueOnce({
        kind: 'executed',
        ok: false,
        result: null,
        sensitiveOutputs: [],
      });

    const capturedTurns: unknown[] = [];
    mocks.streamChatWithGateway
      .mockImplementationOnce((_cfg: unknown, req: { messages: unknown[] }) => {
        capturedTurns.push([...req.messages]);
        return yieldEvents([
          { event: 'text-delta', data: { delta: 'Working… ' } },
          {
            event: 'tool-call',
            data: { toolCallId: 'tc-1', toolName: 'users.delete', input: { userId: 'u-9' } },
          },
          { event: 'tool-call', data: { toolCallId: 'tc-2', toolName: 'users.add', input: {} } },
          { event: 'tool-call', data: { toolCallId: 'tc-3', toolName: 'unknown.tool', input: {} } },
          { event: 'tool-call', data: { toolCallId: 'tc-4', toolName: 'users.add', input: {} } },
          { event: 'tool-call', data: { toolCallId: 'tc-5', toolName: 'users.update', input: {} } },
          { event: 'tool-call', data: { toolCallId: 'tc-6', toolName: 'users.update', input: {} } },
          {
            event: 'finish',
            data: { finishReason: 'tool-calls', usage: { inputTokens: 20, outputTokens: 10 } },
          },
        ]);
      })
      .mockImplementationOnce((_cfg: unknown, req: { messages: unknown[] }) => {
        capturedTurns.push([...req.messages]);
        return yieldEvents([
          { event: 'text-delta', data: { delta: 'Please confirm on the card.' } },
          stopFinish,
        ]);
      });

    const response = await POST(
      makeRequest({ conversationId: 'conv-existing', message: 'Run actions' }),
    );
    const frames = parseSseFrames(await response.text());

    expect(frames.map(({ event }) => event)).toContain('done');
    expect(frames.find(({ event }) => event === 'confirmation-required')?.data).toEqual({
      pendingActionId: 'pa-1',
      toolCallId: 'tc-1',
      actionName: 'users.delete',
      input: { userId: 'u-9' },
      expiresAt: pendingExpires.toISOString(),
    });
    expect(frames.find(({ event }) => event === 'sensitive-output')?.data).toEqual({
      toolCallId: 'tc-2',
      actionName: 'users.add',
      items: [{ key: 'tempPassword', value: 'Secret#Pass99' }],
    });

    expect(mocks.deleteManyPendingActions).toHaveBeenCalledWith({
      where: { userId: 'user-1', status: 'pending', expiresAt: { lte: expect.any(Date) } },
    });
    expectConfirmationToolHistory({
      pendingCreate: mocks.createPendingAction.mock.calls[0]?.[0],
      firstRoundMessages: capturedTurns[0] as unknown[],
      secondRoundMessages: capturedTurns[1] as unknown[],
      savedAssistant: mocks.createMessage.mock.calls[1]?.[0] as {
        data: { content: string; toolTraceJson: string; telemetryTurnId: string };
      },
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
    expect(parseSseFrames(await explicitRes.text())[0]?.data).toMatchObject({
      conversationId: 'conv-3',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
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
    expect(parseSseFrames(await legacyRes.text())[0]?.data).toMatchObject({
      conversationId: 'conv-legacy',
      provider: 'openai',
      model: 'gpt-4.1',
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

    const gatewayErrFrames = parseSseFrames(
      await (await POST(makeRequest({ message: 'Fail' }))).text(),
    );
    expect(gatewayErrFrames.map((f) => f.event)).toEqual(['conversation', 'error']);
    expect(gatewayErrFrames[1]).toEqual({ event: 'error', data: { code: 'INVALID_KEY' } });
    expect(mocks.createMessage).toHaveBeenCalledTimes(1);

    mocks.createMessage
      .mockResolvedValueOnce({ id: 'msg-u-2' })
      .mockRejectedValueOnce(new Error('db write failed'));
    mocks.streamChatWithGateway.mockReturnValueOnce(
      yieldEvents([{ event: 'text-delta', data: { delta: 'partial' } }, stopFinish]),
    );

    const unexpectedFrames = parseSseFrames(
      await (await POST(makeRequest({ message: 'Fail' }))).text(),
    );
    expect(unexpectedFrames.slice(1)).toEqual([
      { event: 'text-delta', data: { delta: 'partial' } },
      { event: 'error', data: { code: 'PROVIDER_UNAVAILABLE' } },
    ]);
    expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), {
      area: 'agent.chat.stream',
    });
  });

  it('opens only the secure cards that apply, keeps the model blind and refuses stale ones', async () => {
    mocks.findUser.mockResolvedValue({ status: 'active', locale: 'en', twoFactorEnabled: true });
    mocks.findFirstKey.mockResolvedValueOnce(anthropicKeyRow);
    mocks.createConversation.mockResolvedValue(makeConversationRow('conv-card'));
    mocks.createMessage.mockResolvedValue({ id: 'msg-card' });
    mocks.prepareOrExecuteToolCall.mockResolvedValueOnce(makeToolNotAllowedOutcome());
    const seen: {
      system: string;
      systemContext?: string;
      tools: { name: string }[];
      messages: unknown[];
    }[] = [];
    mocks.streamChatWithGateway.mockImplementation(
      captureToolCallRounds(seen, [
        { event: 'text-delta', data: { delta: '' } },
        makeToolCallEvent('tc-off', 'ui_disable_two_factor'),
        makeToolCallEvent('tc-old', 'ui_enable_two_factor'),
      ]),
    );

    const response = await POST(makePerformanceChatRequest('Turn off 2FA'));
    const frames = parseSseFrames(await response.text());

    expect(seen[0].tools.map((tool) => tool.name)).not.toContain('ui_enable_two_factor');
    expect(seen[0].systemContext).toContain('two-step verification is ON');
    expect(frames.filter((frame) => frame.event === 'secure-card')).toEqual([
      { event: 'secure-card', data: { toolCallId: 'tc-off', card: 'disableTwoFactor' } },
    ]);
    expect(seen[1].messages).toContainEqual(expect.objectContaining({ toolCallId: 'tc-off' }));
    expect(mocks.prepareOrExecuteToolCall.mock.calls.map((call) => call[1].toolCallId)).toEqual([
      'tc-old',
    ]);
    expect(mocks.sendTelemetryEvents.mock.calls[0]?.[1].events[0]).toMatchObject({
      effect: 'write',
      outcome: 'card_opened',
    });
    expect(
      findTelemetryTurnEvent(mocks.sendTelemetryEvents.mock.calls[0]?.[1].events),
    ).not.toHaveProperty('firstTextMs');
  });

  it('forwards the requested reasoning effort to the gateway', async () => {
    mocks.findFirstKey.mockResolvedValue(anthropicKeyRow);
    mocks.createConversation.mockResolvedValue(makeConversationRow('conv-reasoning'));
    mocks.createMessage.mockResolvedValue({ id: 'msg-reasoning' });
    mocks.streamChatWithGateway.mockReturnValueOnce(yieldEvents([stopFinish]));

    await POST(makeRequest({ message: 'Think carefully', reasoningEffort: 'high' }));

    expect(mocks.streamChatWithGateway.mock.calls[0][1].reasoningEffort).toBe('high');
  });
});
