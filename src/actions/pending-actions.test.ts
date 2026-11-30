import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ActionDescriptor } from '@/lib/action-catalog/types';
import type * as ActionToolsModule from '../chat/action-tools';
import { agentMessages } from '../messages';
import { resolvePendingActionAction } from './pending-actions';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getSessionActionRole: vi.fn(),
  getRequestLocale: vi.fn(),
  reportError: vi.fn(),
  getAgentToolCatalog: vi.fn(),
  findUser: vi.fn(),
  transaction: vi.fn(),
  txFindFirstPending: vi.fn(),
  txUpdateManyPending: vi.fn(),
  updatePending: vi.fn(),
  createMessage: vi.fn(),
  updateConversation: vi.fn(),
  readGatewayConfig: vi.fn(),
  sendTelemetryEvents: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/action-catalog/get-action-catalog', () => ({
  getActionCatalog: vi.fn(),
}));
vi.mock('@/lib/action-catalog/get-session-action-role', () => ({
  getSessionActionRole: mocks.getSessionActionRole,
}));
vi.mock('@/lib/i18n/project-locale', () => ({ PROJECT_LOCALE: 'en' }));
vi.mock('@/lib/i18n/server', () => ({
  getRequestLocale: mocks.getRequestLocale,
}));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('../gateway/config', () => ({ readGatewayConfig: mocks.readGatewayConfig }));
vi.mock('../gateway/telemetry', () => ({ sendTelemetryEvents: mocks.sendTelemetryEvents }));
vi.mock('../chat/action-tools', async (importOriginal) => {
  const actual = await importOriginal<typeof ActionToolsModule>();
  return {
    ...actual,
    getAgentToolCatalog: mocks.getAgentToolCatalog,
  };
});
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUser },
    $transaction: mocks.transaction,
    agentPendingAction: { update: mocks.updatePending },
    agentMessage: { create: mocks.createMessage },
    agentConversation: { update: mocks.updateConversation },
  },
}));

describe('actions/pending-actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestLocale.mockResolvedValue('en');
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValue({ status: 'active' });
    mocks.getSessionActionRole.mockResolvedValue('admin');
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        agentPendingAction: {
          findFirst: mocks.txFindFirstPending,
          updateMany: mocks.txUpdateManyPending,
        },
      }),
    );
    mocks.createMessage.mockResolvedValue({ id: 'msg-new' });
    mocks.updateConversation.mockResolvedValue({});
    mocks.updatePending.mockResolvedValue({});
    mocks.readGatewayConfig.mockReturnValue({ configured: false, reason: 'missing', missing: [] });
  });

  it('rejects unauthenticated, inactive, missing role, invalid input, expired, and race-lost requests', async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-1',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.session,
      data: null,
    });

    mocks.findUser.mockResolvedValueOnce({ status: 'suspended' });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-1',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.inactive,
      data: null,
    });

    mocks.getSessionActionRole.mockResolvedValueOnce(null);
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-1',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.session,
      data: null,
    });

    expect(
      await resolvePendingActionAction({
        pendingActionId: '  ',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.invalid,
      data: null,
    });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-1',
        decision: 'approve',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.invalid,
      data: null,
    });

    mocks.txFindFirstPending.mockResolvedValueOnce(null);
    expect(
      await resolvePendingActionAction({ pendingActionId: 'pa-missing', decision: 'confirm' }),
    ).toMatchObject({ response: 'error' });

    mocks.txFindFirstPending.mockResolvedValueOnce({
      id: 'pa-expired',
      conversationId: 'conv-expired',
      actionName: 'users.delete',
      toolCallId: 'call-expired',
      telemetryTurnId: 'e'.repeat(32),
      inputJson: '{}',
      expiresAt: new Date(Date.now() - 60_000),
    });
    mocks.txUpdateManyPending.mockResolvedValueOnce({ count: 1 });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-expired',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.pendingActionExpired,
      data: null,
    });
    expect(mocks.sendTelemetryEvents).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ events: [expect.objectContaining({ outcome: 'expired' })] }),
    );

    mocks.txFindFirstPending.mockResolvedValueOnce({
      id: 'pa-race',
      conversationId: 'conv-1',
      actionName: 'users.delete',
      inputJson: JSON.stringify({ userId: 'u-2' }),
    });
    mocks.txUpdateManyPending.mockResolvedValueOnce({ count: 0 });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-race',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.pendingActionExpired,
      data: null,
    });
  });

  it('cancels a pending action atomically and records a localized cancellation message', async () => {
    mocks.getRequestLocale.mockResolvedValue('es');
    mocks.txFindFirstPending.mockResolvedValue({
      id: 'pa-cancel',
      conversationId: 'conv-1',
      actionName: 'users.delete',
      inputJson: JSON.stringify({ userId: 'u-2' }),
      toolCallId: 'call-cancel',
      telemetryTurnId: 'd'.repeat(32),
      expiresAt: new Date(Date.now() + 60_000),
    });
    mocks.txUpdateManyPending.mockResolvedValue({ count: 1 });

    const result = await resolvePendingActionAction({
      pendingActionId: ' pa-cancel ',
      decision: 'cancel',
    });

    expect(result).toEqual({
      response: 'success',
      message: agentMessages.es.success.actionCancelled,
      data: {
        pendingActionId: 'pa-cancel',
        actionName: 'users.delete',
        status: 'cancelled',
        sensitiveOutputs: [],
      },
    });
    expect(mocks.txUpdateManyPending).toHaveBeenCalledWith({
      where: { id: 'pa-cancel', userId: 'user-1', status: 'pending' },
      data: { status: 'cancelled', resolvedAt: expect.any(Date) },
    });
    expect(mocks.createMessage).toHaveBeenCalledWith({
      data: {
        conversationId: 'conv-1',
        role: 'assistant',
        content: agentMessages.es.success.actionCancelled,
      },
      select: { id: true },
    });
    expect(mocks.getAgentToolCatalog).not.toHaveBeenCalled();
    expect(mocks.sendTelemetryEvents).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ events: [expect.objectContaining({ outcome: 'cancelled' })] }),
    );
  });

  it('marks failed and returns actionForbidden when role no longer allows the action or stored input is invalid', async () => {
    const pendingRow = {
      id: 'pa-forbid',
      conversationId: 'conv-1',
      actionName: 'users.changeRole',
      inputJson: JSON.stringify({ userId: 'u-2' }),
    };
    mocks.txFindFirstPending.mockResolvedValue(pendingRow);
    mocks.txUpdateManyPending.mockResolvedValue({ count: 1 });
    mocks.getSessionActionRole.mockResolvedValueOnce('member');
    mocks.getAgentToolCatalog.mockReturnValueOnce({
      definitions: [],
      byName: new Map<string, ActionDescriptor>(),
    });

    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-forbid',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.actionForbidden,
      data: null,
    });
    expect(mocks.getAgentToolCatalog).toHaveBeenCalledWith('member');
    expect(mocks.updatePending).toHaveBeenCalledWith({
      where: { id: 'pa-forbid' },
      data: { status: 'failed' },
    });

    const descriptor: ActionDescriptor = {
      name: 'users.delete',
      description: 'Delete user',
      schema: z.object({ userId: z.string().min(1) }),
      roles: ['admin'],
      effect: 'write',
      confirmation: true,
      sensitive: { input: [], output: [] },
      run: vi.fn(),
    };
    mocks.txFindFirstPending.mockResolvedValueOnce({
      ...pendingRow,
      actionName: 'users.delete',
      inputJson: '{broken-json',
    });
    mocks.getAgentToolCatalog.mockReturnValueOnce({
      definitions: [],
      byName: new Map([['users.delete', descriptor]]),
    });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-forbid',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.actionForbidden,
      data: null,
    });

    mocks.txFindFirstPending.mockResolvedValueOnce({
      ...pendingRow,
      actionName: 'users.delete',
      inputJson: JSON.stringify({ userId: '' }),
    });
    mocks.getAgentToolCatalog.mockReturnValueOnce({
      definitions: [],
      byName: new Map([['users.delete', descriptor]]),
    });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-forbid',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.actionForbidden,
      data: null,
    });
    expect(descriptor.run).not.toHaveBeenCalled();
  });

  it('confirms, executes, returns sensitive outputs to caller, and never persists secrets in AgentMessage', async () => {
    const run = vi.fn().mockResolvedValue({
      response: 'success',
      data: { userId: 'u-99', temporaryPassword: 'OneTime#Password99' },
    });
    const descriptor: ActionDescriptor = {
      name: 'users.add',
      description: 'Add user',
      schema: z.object({ email: z.string().email() }),
      roles: ['admin'],
      effect: 'write',
      confirmation: true,
      sensitive: { input: [], output: ['temporaryPassword'] },
      run,
    };
    mocks.txFindFirstPending.mockResolvedValue({
      id: 'pa-confirm',
      conversationId: 'conv-1',
      actionName: 'users.add',
      inputJson: JSON.stringify({ email: 'new@example.com' }),
      toolCallId: 'call-confirm',
      telemetryTurnId: 'c'.repeat(32),
      expiresAt: new Date(Date.now() + 60_000),
    });
    mocks.txUpdateManyPending.mockResolvedValue({ count: 1 });
    mocks.getAgentToolCatalog.mockReturnValue({
      definitions: [],
      byName: new Map([['users.add', descriptor]]),
    });

    const result = await resolvePendingActionAction({
      pendingActionId: 'pa-confirm',
      decision: 'confirm',
    });

    expect(run).toHaveBeenCalledWith({ email: 'new@example.com' });
    expect(result).toEqual({
      response: 'success',
      message: agentMessages.en.success.actionConfirmed,
      data: {
        pendingActionId: 'pa-confirm',
        actionName: 'users.add',
        status: 'confirmed',
        sensitiveOutputs: [{ key: 'temporaryPassword', value: 'OneTime#Password99' }],
      },
    });
    const savedMessageCall = mocks.createMessage.mock.calls[0]?.[0] as {
      data: { content: string };
    };
    expect(savedMessageCall.data.content).toBe(agentMessages.en.success.actionConfirmed);
    expect(savedMessageCall.data.content).not.toContain('OneTime#Password99');
    expect(mocks.sendTelemetryEvents).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        turnId: 'c'.repeat(32),
        events: [expect.objectContaining({ type: 'confirmation', outcome: 'confirmed' })],
      }),
    );
  });

  it('executes a pending action by its original name from the provider-safe catalog', async () => {
    const run = vi.fn().mockResolvedValue({ success: true });
    const descriptor: ActionDescriptor = {
      name: 'users.changeRole',
      description: 'Change user role',
      schema: z.object({ userId: z.string(), role: z.string() }),
      roles: ['admin'],
      effect: 'write',
      confirmation: true,
      sensitive: { input: [], output: [] },
      run,
    };
    mocks.txFindFirstPending.mockResolvedValue({
      id: 'pa-change-role',
      conversationId: 'conv-1',
      actionName: 'users.changeRole',
      inputJson: JSON.stringify({ userId: 'u-2', role: 'editor' }),
    });
    mocks.txUpdateManyPending.mockResolvedValue({ count: 1 });
    mocks.getAgentToolCatalog.mockReturnValue({
      definitions: [{ name: 'users_changeRole' }],
      byName: new Map([['users_changeRole', descriptor]]),
    });

    const result = await resolvePendingActionAction({
      pendingActionId: 'pa-change-role',
      decision: 'confirm',
    });

    expect(mocks.getAgentToolCatalog).toHaveBeenCalledWith('admin');
    expect(run).toHaveBeenCalledWith({ userId: 'u-2', role: 'editor' });
    expect(result).toEqual({
      response: 'success',
      message: agentMessages.en.success.actionConfirmed,
      data: {
        pendingActionId: 'pa-change-role',
        actionName: 'users.changeRole',
        status: 'confirmed',
        sensitiveOutputs: [],
      },
    });
  });

  it('handles non-object success results, thrown errors, failed structured responses, and unexpected errors', async () => {
    const basePending = {
      id: 'pa-run',
      conversationId: 'conv-1',
      actionName: 'users.update',
      inputJson: JSON.stringify({ id: 'u-1' }),
    };
    mocks.txFindFirstPending.mockResolvedValue(basePending);
    mocks.txUpdateManyPending.mockResolvedValue({ count: 1 });

    const makeDescriptor = (run: () => Promise<unknown>): ActionDescriptor => ({
      name: 'users.update',
      description: 'Update user',
      schema: z.object({ id: z.string().min(1) }),
      roles: ['admin'],
      effect: 'write',
      confirmation: true,
      sensitive: { input: [], output: [] },
      run,
    });

    mocks.getAgentToolCatalog.mockReturnValueOnce({
      definitions: [],
      byName: new Map([['users.update', makeDescriptor(async () => 'ok')]]),
    });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-run',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'success',
      message: agentMessages.en.success.actionConfirmed,
      data: {
        pendingActionId: 'pa-run',
        actionName: 'users.update',
        status: 'confirmed',
        sensitiveOutputs: [],
      },
    });

    mocks.getAgentToolCatalog.mockReturnValueOnce({
      definitions: [],
      byName: new Map([
        [
          'users.update',
          makeDescriptor(async () => {
            throw new Error('db constraint');
          }),
        ],
      ]),
    });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-run',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.actionFailed,
      data: null,
    });

    mocks.getAgentToolCatalog.mockReturnValueOnce({
      definitions: [],
      byName: new Map([['users.update', makeDescriptor(async () => ({ success: false }))]]),
    });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-run',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.actionFailed,
      data: null,
    });

    mocks.getAgentToolCatalog.mockReturnValueOnce({
      definitions: [],
      byName: new Map([['users.update', makeDescriptor(async () => ({ response: 'error' }))]]),
    });
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-run',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.actionFailed,
      data: null,
    });

    mocks.transaction.mockRejectedValueOnce(new Error('tx down'));
    expect(
      await resolvePendingActionAction({
        pendingActionId: 'pa-run',
        decision: 'confirm',
      }),
    ).toEqual({
      response: 'error',
      message: agentMessages.en.errors.unexpected,
      data: null,
    });
    expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), {
      area: 'agent.pendingActions.resolve',
    });
  });
});
