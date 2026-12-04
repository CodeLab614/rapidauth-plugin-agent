import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ActionDescriptor } from '@/lib/action-catalog/types';
import {
  extractSensitiveOutput,
  getAgentToolCatalog,
  PENDING_ACTION_TTL_MS,
  prepareOrExecuteToolCall,
} from './action-tools';

const mocks = vi.hoisted(() => ({
  getActionCatalog: vi.fn(),
}));

vi.mock('@/lib/action-catalog/get-action-catalog', () => ({
  getActionCatalog: mocks.getActionCatalog,
}));

function createDescriptor(
  overrides: Partial<ActionDescriptor> & Pick<ActionDescriptor, 'name' | 'effect'>,
): ActionDescriptor {
  return {
    description: `Description for ${overrides.name}`,
    schema: z.object({ limit: z.number().int().min(1).optional() }),
    roles: ['admin', 'user'],
    confirmation: false,
    sensitive: { input: [], output: [] },
    run: async () => ({ ok: true }),
    ...overrides,
  };
}

describe('chat/action-tools', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exports PENDING_ACTION_TTL_MS as 15 minutes', () => {
    expect(PENDING_ACTION_TTL_MS).toBe(15 * 60 * 1000);
  });

  describe('extractSensitiveOutput', () => {
    it('returns unchanged result and empty sensitive list when keys are empty or value is non-object', () => {
      const record = { password: 'secret', ok: true };
      expect(extractSensitiveOutput(record, [])).toEqual({
        sanitized: record,
        sensitiveOutputs: [],
      });
      expect(extractSensitiveOutput(null, ['password'])).toEqual({
        sanitized: null,
        sensitiveOutputs: [],
      });
      expect(extractSensitiveOutput('plain', ['password'])).toEqual({
        sanitized: 'plain',
        sensitiveOutputs: [],
      });
      expect(extractSensitiveOutput([1, 2], ['password'])).toEqual({
        sanitized: [1, 2],
        sensitiveOutputs: [],
      });
    });

    it('extracts scalar sensitive values from top-level and nested data without mutating originals', () => {
      const originalData = {
        email: 'ada@example.com',
        temporaryPassword: 'Temp!Password123',
        pinCode: 4829,
        flag: true,
        emptySecret: '',
        nestedObject: { hidden: true },
      };
      const original = {
        response: 'success',
        recoveryCode: 'RC-9999',
        data: originalData,
      };

      const extracted = extractSensitiveOutput(original, [
        'recoveryCode',
        'temporaryPassword',
        'pinCode',
        'flag',
        'emptySecret',
        'nestedObject',
      ]);

      expect(extracted).toEqual({
        sanitized: {
          response: 'success',
          data: {
            email: 'ada@example.com',
          },
        },
        sensitiveOutputs: [
          { key: 'recoveryCode', value: 'RC-9999' },
          { key: 'temporaryPassword', value: 'Temp!Password123' },
          { key: 'pinCode', value: '4829' },
          { key: 'flag', value: 'true' },
        ],
      });
      expect(original.recoveryCode).toBe('RC-9999');
      expect(originalData.temporaryPassword).toBe('Temp!Password123');
    });

    it('skips nested extraction when data is not a plain object or data itself is sensitive', () => {
      expect(
        extractSensitiveOutput({ response: 'success', data: ['a', 'b'], secret: 'abc' }, [
          'secret',
        ]),
      ).toEqual({
        sanitized: { response: 'success', data: ['a', 'b'] },
        sensitiveOutputs: [{ key: 'secret', value: 'abc' }],
      });

      expect(
        extractSensitiveOutput({ response: 'success', data: { secret: 'x' } }, ['data']),
      ).toEqual({
        sanitized: { response: 'success' },
        sensitiveOutputs: [],
      });
    });
  });

  describe('getAgentToolCatalog', () => {
    it('includes both read and write actions while excluding descriptors with sensitive inputs', () => {
      const readDescriptor = createDescriptor({
        name: 'users.list',
        effect: 'read',
      });
      const writeDescriptor = createDescriptor({
        name: 'users.add',
        effect: 'write',
        confirmation: true,
      });
      const sensitiveInputDescriptor = createDescriptor({
        name: 'account.changePassword',
        effect: 'write',
        sensitive: { input: ['currentPassword', 'newPassword'], output: [] },
      });
      mocks.getActionCatalog.mockReturnValue([
        readDescriptor,
        writeDescriptor,
        sensitiveInputDescriptor,
      ]);

      const catalog = getAgentToolCatalog('admin');

      expect(mocks.getActionCatalog).toHaveBeenCalledWith('admin');
      expect(catalog.definitions.map((item) => item.name)).toEqual(['users_add', 'users_list']);
      expect(catalog.byName.get('users_list')).toBe(readDescriptor);
      expect(catalog.byName.get('users_add')).toBe(writeDescriptor);
      expect(catalog.byName.has('account_changePassword')).toBe(false);
      // Provider-safe names only: Anthropic and OpenAI reject dots in tool names.
      catalog.definitions.forEach((item) => expect(item.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/));
    });

    it('orders definitions by canonical action name regardless of catalog source order', () => {
      const zAction = createDescriptor({ name: 'users.zed', effect: 'read' });
      const aAction = createDescriptor({ name: 'users.ada', effect: 'write' });

      const first = getAgentToolCatalog('admin', [zAction, aAction]);
      const second = getAgentToolCatalog('admin', [aAction, zAction]);

      expect(first.definitions.map((tool) => tool.name)).toEqual(['users_ada', 'users_zed']);
      expect(second.definitions).toEqual(first.definitions);

      const duplicateNames = getAgentToolCatalog('admin', [aAction, aAction]);
      expect(duplicateNames.definitions.map((tool) => tool.name)).toEqual([
        'users_ada',
        'users_ada_2',
      ]);
    });

    it('uses explicit descriptors and falls back to an empty object schema when serialization fails', () => {
      const brokenSchema = {} as z.ZodType;
      const descriptor = createDescriptor({
        name: 'users.update',
        effect: 'write',
        schema: brokenSchema,
      });

      const catalog = getAgentToolCatalog('user', [descriptor]);

      expect(mocks.getActionCatalog).not.toHaveBeenCalled();
      expect(catalog.definitions[0]?.inputSchema).toEqual({
        type: 'object',
        properties: {},
      });
    });
  });

  describe('prepareOrExecuteToolCall', () => {
    it('rejects unknown tools and descriptors carrying sensitive inputs', async () => {
      const sensitiveDescriptor = createDescriptor({
        name: 'secrets.upload',
        effect: 'write',
        sensitive: { input: ['apiKey'], output: [] },
      });
      const byName = new Map<string, ActionDescriptor>([['secrets.upload', sensitiveDescriptor]]);

      expect(
        await prepareOrExecuteToolCall(byName, {
          toolCallId: 'tc-1',
          toolName: 'missing.tool',
          input: {},
        }),
      ).toEqual({
        kind: 'executed',
        ok: false,
        result: { error: 'Tool not allowed' },
        sensitiveOutputs: [],
      });

      expect(
        await prepareOrExecuteToolCall(byName, {
          toolCallId: 'tc-2',
          toolName: 'secrets.upload',
          input: {},
        }),
      ).toEqual({
        kind: 'executed',
        ok: false,
        result: { error: 'Tool not allowed' },
        sensitiveOutputs: [],
      });
    });

    it('rejects invalid input before confirmation checks or execution', async () => {
      const run = vi.fn();
      const descriptor = createDescriptor({
        name: 'users.add',
        effect: 'write',
        confirmation: true,
        schema: z.object({ email: z.string().email() }),
        run,
      });
      const byName = new Map<string, ActionDescriptor>([['users.add', descriptor]]);

      const outcome = await prepareOrExecuteToolCall(byName, {
        toolCallId: 'tc-3',
        toolName: 'users.add',
        input: { email: 'not-an-email' },
      });

      expect(outcome).toEqual({
        kind: 'executed',
        ok: false,
        result: { error: 'Invalid tool input' },
        sensitiveOutputs: [],
      });
      expect(run).not.toHaveBeenCalled();
    });

    it('gates confirmation-required actions (static and confirmWhen) without executing run', async () => {
      const runStatic = vi.fn();
      const staticDescriptor = createDescriptor({
        name: 'users.delete',
        effect: 'write',
        confirmation: true,
        schema: z.object({ userId: z.string().min(1) }),
        run: runStatic,
      });
      const runConditional = vi.fn();
      const conditionalDescriptor = createDescriptor({
        name: 'users.add',
        effect: 'write',
        confirmation: false,
        confirmWhen: (values) => (values as { role?: string }).role === 'admin',
        schema: z.object({
          email: z.string().email(),
          role: z.enum(['user', 'admin']),
        }),
        run: runConditional,
      });
      const scalarSchemaDescriptor = createDescriptor({
        name: 'scalar.confirm',
        effect: 'write',
        confirmation: true,
        schema: z.object({}).transform(() => 'confirm-me'),
        run: runStatic,
      });
      const byName = new Map<string, ActionDescriptor>([
        ['users.delete', staticDescriptor],
        ['users.add', conditionalDescriptor],
        ['scalar.confirm', scalarSchemaDescriptor],
      ]);

      expect(
        await prepareOrExecuteToolCall(byName, {
          toolCallId: 'tc-4',
          toolName: 'users.delete',
          input: { userId: 'u-9' },
        }),
      ).toEqual({
        kind: 'confirmation_required',
        actionName: 'users.delete',
        description: 'Description for users.delete',
        validatedInput: { userId: 'u-9' },
      });

      expect(
        await prepareOrExecuteToolCall(byName, {
          toolCallId: 'tc-5',
          toolName: 'users.add',
          input: { email: 'boss@example.com', role: 'admin' },
        }),
      ).toEqual({
        kind: 'confirmation_required',
        actionName: 'users.add',
        description: 'Description for users.add',
        validatedInput: { email: 'boss@example.com', role: 'admin' },
      });

      expect(
        await prepareOrExecuteToolCall(byName, {
          toolCallId: 'tc-6',
          toolName: 'scalar.confirm',
          input: {},
        }),
      ).toEqual({
        kind: 'confirmation_required',
        actionName: 'scalar.confirm',
        description: 'Description for scalar.confirm',
        validatedInput: {},
      });

      expect(runStatic).not.toHaveBeenCalled();
      expect(runConditional).not.toHaveBeenCalled();
    });

    it('executes non-confirming actions, isolates sensitive outputs, and handles runtime errors', async () => {
      const run = vi.fn().mockResolvedValue({
        response: 'success',
        data: { userId: 'u-2', tempPassword: 'Generated#Password1' },
      });
      const descriptor = createDescriptor({
        name: 'users.add',
        effect: 'write',
        confirmation: false,
        confirmWhen: (values) => (values as { role?: string }).role === 'admin',
        schema: z.object({
          email: z.string().email(),
          role: z.enum(['user', 'admin']),
        }),
        sensitive: { input: [], output: ['tempPassword'] },
        run,
      });
      const failingDescriptor = createDescriptor({
        name: 'users.fail',
        effect: 'read',
        run: async () => {
          throw new Error('sensitive internal stack');
        },
      });
      const byName = new Map<string, ActionDescriptor>([
        ['users.add', descriptor],
        ['users.fail', failingDescriptor],
      ]);

      const executed = await prepareOrExecuteToolCall(byName, {
        toolCallId: 'tc-7',
        toolName: 'users.add',
        input: { email: 'member@example.com', role: 'user' },
      });

      expect(run).toHaveBeenCalledWith({
        email: 'member@example.com',
        role: 'user',
      });
      expect(executed).toEqual({
        kind: 'executed',
        ok: true,
        result: { response: 'success', data: { userId: 'u-2' } },
        sensitiveOutputs: [{ key: 'tempPassword', value: 'Generated#Password1' }],
      });

      const failed = await prepareOrExecuteToolCall(byName, {
        toolCallId: 'tc-8',
        toolName: 'users.fail',
        input: {},
      });
      expect(failed).toEqual({
        kind: 'executed',
        ok: false,
        result: { error: 'Tool execution failed' },
        sensitiveOutputs: [],
      });
    });
  });
});
