import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  configuredGateway,
  makeRequest,
  makeUsersListCatalog,
  parseSseFrames,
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
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/action-catalog/get-session-action-role', () => ({
  getSessionActionRole: mocks.getSessionActionRole,
}));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: mocks.getRequestLocale }));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('../gateway/config', () => ({ readGatewayConfig: mocks.readGatewayConfig }));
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
    },
  },
}));

describe('api/chat secure cards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValue({ status: 'active', name: 'Ada Lovelace', locale: 'en' });
    mocks.findFirstAccount.mockResolvedValue({ id: 'acc-1' });
    mocks.getSessionActionRole.mockResolvedValue('admin');
    mocks.getRequestLocale.mockResolvedValue('en');
    mocks.readGatewayConfig.mockReturnValue(configuredGateway);
    mocks.deleteManyPendingActions.mockResolvedValue({ count: 0 });
    mocks.getAgentToolCatalog.mockReturnValue(makeUsersListCatalog());
  });

  it('opens secure cards for UI tools without running anything and keeps the model blind', async () => {
    mocks.findFirstKey.mockResolvedValue({
      provider: 'anthropic',
      encryptedKey: 'cipher',
      defaultModel: 'claude-sonnet-4-5',
    });
    mocks.createConversation.mockResolvedValue({
      id: 'conv-card',
      title: 'Card',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
    });
    mocks.createMessage.mockResolvedValue({ id: 'msg-a' });
    const requests: { tools: { name: string }[]; messages: unknown[] }[] = [];
    const record = (_cfg: unknown, req: (typeof requests)[number]) =>
      requests.push({ tools: req.tools, messages: [...req.messages] });
    const toolCall = {
      event: 'tool-call' as const,
      data: { toolCallId: 'tc-ui', toolName: 'ui_enable_two_factor', input: {} },
    };
    mocks.streamChatWithGateway
      .mockImplementationOnce((...args: [unknown, (typeof requests)[number]]) => {
        record(...args);
        return yieldEvents([toolCall]);
      })
      .mockImplementationOnce((...args: [unknown, (typeof requests)[number]]) => {
        record(...args);
        return yieldEvents([{ event: 'text-delta', data: { delta: 'Complete it.' } }, stopFinish]);
      });

    const frames = parseSseFrames(
      await (await POST(makeRequest({ message: 'Turn on 2FA' }))).text(),
    );

    expect(frames[1]).toEqual({
      event: 'secure-card',
      data: { toolCallId: 'tc-ui', card: 'enableTwoFactor' },
    });
    expect(requests[0].tools.map((tool) => tool.name)).toEqual([
      'users.list',
      'ui_enable_two_factor',
      'ui_change_password',
      'ui_upload_avatar',
      'ui_delete_account',
    ]);
    expect(requests[1].messages.at(-1)).toMatchObject({
      role: 'tool',
      toolCallId: 'tc-ui',
      result: { status: 'card_opened' },
    });
    expect(mocks.prepareOrExecuteToolCall).not.toHaveBeenCalled();
  });

  it('offers the disable card once 2FA is on and refuses a stale enable call', async () => {
    mocks.findUser.mockResolvedValue({
      status: 'active',
      name: 'Ada',
      locale: 'en',
      twoFactorEnabled: true,
    });
    mocks.findFirstKey.mockResolvedValueOnce({
      provider: 'anthropic',
      encryptedKey: 'cipher',
      defaultModel: 'claude-sonnet-4-5',
    });
    mocks.createConversation.mockResolvedValue({
      id: 'conv-on',
      title: 'On',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
    });
    mocks.createMessage.mockResolvedValue({ id: 'msg-on' });
    mocks.prepareOrExecuteToolCall.mockResolvedValueOnce({
      kind: 'executed',
      ok: false,
      result: { error: 'Tool not allowed' },
      sensitiveOutputs: [],
    });
    const seen: { system: string; tools: { name: string }[] }[] = [];
    mocks.streamChatWithGateway
      .mockImplementationOnce((_cfg: unknown, req: (typeof seen)[number]) => {
        seen.push(req);
        return yieldEvents([
          {
            event: 'tool-call' as const,
            data: { toolCallId: 'tc-old', toolName: 'ui_enable_two_factor', input: {} },
          },
        ]);
      })
      .mockImplementationOnce(() => yieldEvents([stopFinish]));

    const body = await (await POST(makeRequest({ message: 'Who are the users?' }))).text();

    const names = seen[0].tools.map((tool) => tool.name);
    expect(names).toContain('ui_disable_two_factor');
    expect(names).not.toContain('ui_enable_two_factor');
    expect(seen[0].system).toContain('two-step verification is ON');
    expect(body).not.toContain('event: secure-card');
    expect(mocks.prepareOrExecuteToolCall).toHaveBeenCalledTimes(1);
  });
});
