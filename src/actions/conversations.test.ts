import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../messages';
import {
  deleteConversationAction,
  getConversationAction,
  listConversationsAction,
  setDashboardViewAction,
} from './conversations';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestLocale: vi.fn(),
  reportError: vi.fn(),
  findUser: vi.fn(),
  updateUser: vi.fn(),
  countProviderKeys: vi.fn(),
  findManyConversations: vi.fn(),
  findFirstConversation: vi.fn(),
  deleteManyConversations: vi.fn(),
  findManyMessages: vi.fn(),
  findManyPendingActions: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/i18n/project-locale', () => ({ PROJECT_LOCALE: 'en' }));
vi.mock('@/lib/i18n/server', () => ({
  getRequestLocale: mocks.getRequestLocale,
}));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mocks.findUser,
      update: mocks.updateUser,
    },
    agentProviderKey: {
      count: mocks.countProviderKeys,
    },
    agentConversation: {
      findMany: mocks.findManyConversations,
      findFirst: mocks.findFirstConversation,
      deleteMany: mocks.deleteManyConversations,
    },
    agentMessage: {
      findMany: mocks.findManyMessages,
    },
    agentPendingAction: {
      findMany: mocks.findManyPendingActions,
    },
  },
}));

describe('actions/conversations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestLocale.mockResolvedValue('en');
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValue({ status: 'active' });
  });

  describe('setDashboardViewAction', () => {
    it('updates User.dashboardView for an active signed-in user with a connected provider', async () => {
      mocks.countProviderKeys.mockResolvedValueOnce(1);
      mocks.updateUser.mockResolvedValue({
        id: 'user-1',
        dashboardView: 'agent',
      });

      const result = await setDashboardViewAction({ view: 'agent' });

      expect(result).toEqual({
        response: 'success',
        message: agentMessages.en.success.viewUpdated,
        data: { view: 'agent' },
      });
      expect(mocks.countProviderKeys).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });
      expect(mocks.updateUser).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { dashboardView: 'agent' },
      });
    });

    it('rejects switching to agent view when no provider key is connected', async () => {
      mocks.countProviderKeys.mockResolvedValueOnce(0);

      const result = await setDashboardViewAction({ view: 'agent' });

      expect(result).toEqual({
        response: 'error',
        message: agentMessages.en.errors.providerRequired,
        data: null,
      });
      expect(mocks.updateUser).not.toHaveBeenCalled();
    });

    it('rejects unauthenticated, inactive, invalid input, and unexpected errors', async () => {
      mocks.getSession.mockResolvedValueOnce(null);
      expect(await setDashboardViewAction({ view: 'dashboard' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.session,
        data: null,
      });

      mocks.findUser.mockResolvedValueOnce({ status: 'suspended' });
      expect(await setDashboardViewAction({ view: 'dashboard' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.inactive,
        data: null,
      });

      expect(await setDashboardViewAction({ view: 'other' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.invalid,
        data: null,
      });
      expect(mocks.updateUser).not.toHaveBeenCalled();

      mocks.updateUser.mockRejectedValueOnce(new Error('db down'));
      expect(await setDashboardViewAction({ view: 'dashboard' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.unexpected,
        data: null,
      });
      expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), {
        area: 'agent.view.set',
      });
    });
  });

  describe('listConversationsAction', () => {
    it('lists up to 50 owned conversations ordered by updatedAt desc and id desc', async () => {
      const updatedAt = new Date('2026-11-29T06:00:00.000Z');
      mocks.findManyConversations.mockResolvedValue([
        {
          id: 'conv-1',
          title: 'Active users summary',
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
          updatedAt,
        },
      ]);

      const result = await listConversationsAction();

      expect(result).toEqual({
        response: 'success',
        message: agentMessages.en.success.conversationsLoaded,
        data: [
          {
            id: 'conv-1',
            title: 'Active users summary',
            provider: 'anthropic',
            model: 'claude-sonnet-4-5',
            updatedAt: updatedAt.toISOString(),
          },
        ],
      });
      expect(mocks.findManyConversations).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        select: {
          id: true,
          title: true,
          provider: true,
          model: true,
          updatedAt: true,
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: 50,
      });
    });

    it('rejects unauthenticated requests and reports unexpected errors', async () => {
      mocks.getSession.mockResolvedValueOnce(null);
      expect(await listConversationsAction()).toEqual({
        response: 'error',
        message: agentMessages.en.errors.session,
        data: null,
      });

      mocks.findManyConversations.mockRejectedValueOnce(new Error('db fail'));
      expect(await listConversationsAction()).toEqual({
        response: 'error',
        message: agentMessages.en.errors.unexpected,
        data: null,
      });
      expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), {
        area: 'agent.conversations.list',
      });
    });
  });

  describe('getConversationAction', () => {
    it('returns an owned conversation with up to 200 ordered messages and safely parsed tool traces', async () => {
      const updatedAt = new Date('2026-11-29T06:10:00.000Z');
      const createdAt1 = new Date('2026-11-29T06:05:00.000Z');
      const createdAt2 = new Date('2026-11-29T06:06:00.000Z');
      const createdAt3 = new Date('2026-11-29T06:07:00.000Z');
      const createdAt4 = new Date('2026-11-29T06:08:00.000Z');

      mocks.findFirstConversation.mockResolvedValue({
        id: 'conv-1',
        title: 'Users report',
        provider: 'openai',
        model: 'gpt-4.1',
        updatedAt,
      });
      const pendingExpires = new Date('2026-11-29T06:30:00.000Z');
      mocks.findManyPendingActions.mockResolvedValue([
        {
          id: 'pa-1',
          toolCallId: 'tc-9',
          actionName: 'users.delete',
          inputJson: JSON.stringify({ userId: 'u-9' }),
          expiresAt: pendingExpires,
        },
        {
          id: 'pa-2',
          toolCallId: 'tc-10',
          actionName: 'users.update',
          inputJson: '{invalid-json',
          expiresAt: pendingExpires,
        },
        {
          id: 'pa-3',
          toolCallId: 'tc-11',
          actionName: 'users.reset',
          inputJson: JSON.stringify(['not-an-object']),
          expiresAt: pendingExpires,
        },
      ]);
      mocks.findManyMessages.mockResolvedValue([
        {
          id: 'msg-1',
          role: 'user',
          content: 'How many users?',
          toolTraceJson: null,
          telemetryTurnId: null,
          createdAt: createdAt1,
        },
        {
          id: 'msg-2',
          role: 'assistant',
          content: 'There are 10 users.',
          toolTraceJson: JSON.stringify([
            { toolCallId: 'tc-1', toolName: 'users_list', actionName: 'users.list', ok: true },
            { toolCallId: 'tc-0', toolName: 'users.list', ok: true },
          ]),
          telemetryTurnId: 'a'.repeat(32),
          createdAt: createdAt2,
        },
        {
          id: 'msg-3',
          role: 'assistant',
          content: 'Corrupt json trace',
          toolTraceJson: '{not-json',
          telemetryTurnId: null,
          createdAt: createdAt3,
        },
        {
          id: 'msg-4',
          role: 'assistant',
          content: 'Invalid schema trace',
          toolTraceJson: JSON.stringify([{ bad: true }]),
          telemetryTurnId: null,
          createdAt: createdAt4,
        },
      ]);

      const result = await getConversationAction({
        conversationId: ' conv-1 ',
      });

      expect(result).toEqual({
        response: 'success',
        message: agentMessages.en.success.conversationLoaded,
        data: {
          id: 'conv-1',
          title: 'Users report',
          provider: 'openai',
          model: 'gpt-4.1',
          updatedAt: updatedAt.toISOString(),
          messages: [
            {
              id: 'msg-1',
              role: 'user',
              content: 'How many users?',
              toolTrace: [],
              createdAt: createdAt1.toISOString(),
              telemetryTurnId: null,
            },
            {
              id: 'msg-2',
              role: 'assistant',
              content: 'There are 10 users.',
              toolTrace: [
                { toolCallId: 'tc-1', toolName: 'users_list', actionName: 'users.list', ok: true },
                { toolCallId: 'tc-0', toolName: 'users.list', ok: true },
              ],
              createdAt: createdAt2.toISOString(),
              telemetryTurnId: 'a'.repeat(32),
            },
            {
              id: 'msg-3',
              role: 'assistant',
              content: 'Corrupt json trace',
              toolTrace: [],
              createdAt: createdAt3.toISOString(),
              telemetryTurnId: null,
            },
            {
              id: 'msg-4',
              role: 'assistant',
              content: 'Invalid schema trace',
              toolTrace: [],
              createdAt: createdAt4.toISOString(),
              telemetryTurnId: null,
            },
          ],
          pendingActions: [
            {
              id: 'pa-1',
              toolCallId: 'tc-9',
              actionName: 'users.delete',
              input: { userId: 'u-9' },
              status: 'pending',
              expiresAt: pendingExpires.toISOString(),
            },
            {
              id: 'pa-2',
              toolCallId: 'tc-10',
              actionName: 'users.update',
              input: {},
              status: 'pending',
              expiresAt: pendingExpires.toISOString(),
            },
            {
              id: 'pa-3',
              toolCallId: 'tc-11',
              actionName: 'users.reset',
              input: {},
              status: 'pending',
              expiresAt: pendingExpires.toISOString(),
            },
          ],
        },
      });
      expect(mocks.findFirstConversation).toHaveBeenCalledWith({
        where: { id: 'conv-1', userId: 'user-1' },
        select: {
          id: true,
          title: true,
          provider: true,
          model: true,
          updatedAt: true,
        },
      });
      expect(mocks.findManyMessages).toHaveBeenCalledWith({
        where: { conversationId: 'conv-1' },
        select: {
          id: true,
          role: true,
          content: true,
          toolTraceJson: true,
          telemetryTurnId: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 200,
      });
      expect(mocks.findManyPendingActions).toHaveBeenCalledWith({
        where: {
          conversationId: 'conv-1',
          userId: 'user-1',
          status: 'pending',
          expiresAt: { gt: expect.any(Date) },
        },
        select: {
          id: true,
          toolCallId: true,
          actionName: true,
          inputJson: true,
          expiresAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 20,
      });
    });

    it('rejects unauthenticated, invalid input, missing/unowned conversation, and unexpected errors', async () => {
      mocks.getSession.mockResolvedValueOnce(null);
      expect(await getConversationAction({ conversationId: 'conv-1' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.session,
        data: null,
      });

      expect(await getConversationAction({ conversationId: '   ' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.invalid,
        data: null,
      });

      mocks.findFirstConversation.mockResolvedValueOnce(null);
      expect(await getConversationAction({ conversationId: 'conv-other' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.conversationNotFound,
        data: null,
      });

      mocks.findFirstConversation.mockRejectedValueOnce(new Error('query boom'));
      expect(await getConversationAction({ conversationId: 'conv-1' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.unexpected,
        data: null,
      });
      expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), {
        area: 'agent.conversations.get',
      });
    });
  });

  describe('deleteConversationAction', () => {
    it('deletes an owned conversation when count === 1', async () => {
      mocks.deleteManyConversations.mockResolvedValue({ count: 1 });

      const result = await deleteConversationAction({
        conversationId: 'conv-1',
      });

      expect(result).toEqual({
        response: 'success',
        message: agentMessages.en.success.conversationDeleted,
        data: { conversationId: 'conv-1' },
      });
      expect(mocks.deleteManyConversations).toHaveBeenCalledWith({
        where: { id: 'conv-1', userId: 'user-1' },
      });
    });

    it('rejects unauthenticated, invalid input, not-found count, and unexpected errors', async () => {
      mocks.getSession.mockResolvedValueOnce(null);
      expect(await deleteConversationAction({ conversationId: 'conv-1' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.session,
        data: null,
      });

      expect(await deleteConversationAction({ conversationId: '' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.invalid,
        data: null,
      });

      mocks.deleteManyConversations.mockResolvedValueOnce({ count: 0 });
      expect(await deleteConversationAction({ conversationId: 'conv-missing' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.conversationNotFound,
        data: null,
      });

      mocks.deleteManyConversations.mockRejectedValueOnce(new Error('delete boom'));
      expect(await deleteConversationAction({ conversationId: 'conv-1' })).toEqual({
        response: 'error',
        message: agentMessages.en.errors.unexpected,
        data: null,
      });
      expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), {
        area: 'agent.conversations.delete',
      });
    });
  });
});
