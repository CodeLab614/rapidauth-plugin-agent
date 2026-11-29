import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ActionDescriptor } from '@/lib/action-catalog/types';
import {
  executeReadOnlyTool,
  getReadOnlyToolCatalog,
  MAX_TOOL_ROUNDS,
  stripSensitiveKeys,
} from './read-only-tools';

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

describe('chat/read-only-tools', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exports MAX_TOOL_ROUNDS as 5', () => {
    expect(MAX_TOOL_ROUNDS).toBe(5);
  });

  describe('stripSensitiveKeys', () => {
    it('returns non-objects and unchanged values when sensitiveKeys is empty', () => {
      const record = { token: 'secret', count: 3 };
      expect(stripSensitiveKeys(record, [])).toBe(record);
      expect(stripSensitiveKeys(null, ['token'])).toBeNull();
      expect(stripSensitiveKeys('plain', ['token'])).toBe('plain');
      expect(stripSensitiveKeys([1, 2], ['token'])).toEqual([1, 2]);
    });

    it('strips sensitive keys from top-level and nested data objects without mutating originals', () => {
      const originalData = {
        email: 'admin@example.com',
        secretToken: 'tok-123',
        total: 12,
      };
      const original = {
        success: true,
        apiKey: 'sk-123',
        data: originalData,
      };

      const sanitized = stripSensitiveKeys(original, ['apiKey', 'secretToken']);

      expect(sanitized).toEqual({
        success: true,
        data: {
          email: 'admin@example.com',
          total: 12,
        },
      });
      expect(original.apiKey).toBe('sk-123');
      expect(originalData.secretToken).toBe('tok-123');
    });

    it('preserves non-plain data properties while stripping top-level sensitive keys', () => {
      const original = {
        response: 'success',
        passwordHash: 'hash',
        data: ['a', 'b'],
      };

      expect(stripSensitiveKeys(original, ['passwordHash'])).toEqual({
        response: 'success',
        data: ['a', 'b'],
      });
    });
  });

  describe('getReadOnlyToolCatalog', () => {
    it('loads descriptors from getActionCatalog(role) and filters strictly to read actions', () => {
      const readDescriptor = createDescriptor({
        name: 'users.list',
        effect: 'read',
      });
      const writeDescriptor = createDescriptor({
        name: 'users.delete',
        effect: 'write',
      });
      mocks.getActionCatalog.mockReturnValue([readDescriptor, writeDescriptor]);

      const catalog = getReadOnlyToolCatalog('admin');

      expect(mocks.getActionCatalog).toHaveBeenCalledWith('admin');
      expect(catalog.definitions).toHaveLength(1);
      expect(catalog.definitions[0]?.name).toBe('users.list');
      expect(catalog.definitions[0]?.description).toBe('Description for users.list');
      expect(catalog.definitions[0]?.inputSchema).toMatchObject({
        type: 'object',
        properties: {
          limit: { type: 'integer', minimum: 1 },
        },
      });
      expect(catalog.byName.get('users.list')).toBe(readDescriptor);
      expect(catalog.byName.has('users.delete')).toBe(false);
    });

    it('accepts an explicit descriptors list and falls back when JSON Schema conversion throws', () => {
      const brokenSchema = {} as z.ZodType;
      const readDescriptor = createDescriptor({
        name: 'profile.get',
        effect: 'read',
        schema: brokenSchema,
      });

      const catalog = getReadOnlyToolCatalog('user', [readDescriptor]);

      expect(catalog.definitions[0]?.inputSchema).toEqual({
        type: 'object',
        properties: {},
      });
      expect(mocks.getActionCatalog).not.toHaveBeenCalled();
    });
  });

  describe('executeReadOnlyTool', () => {
    it('rejects unknown tools and write tools', async () => {
      const writeDescriptor = createDescriptor({
        name: 'users.delete',
        effect: 'write',
      });
      const byName = new Map<string, ActionDescriptor>([['users.delete', writeDescriptor]]);

      expect(
        await executeReadOnlyTool(byName, {
          toolCallId: 'tc-1',
          toolName: 'missing.tool',
          input: {},
        }),
      ).toEqual({ ok: false, result: { error: 'Unknown tool' } });

      expect(
        await executeReadOnlyTool(byName, {
          toolCallId: 'tc-2',
          toolName: 'users.delete',
          input: {},
        }),
      ).toEqual({
        ok: false,
        result: { error: 'Write tools are not permitted' },
      });
    });

    it('rejects invalid input before invoking descriptor.run', async () => {
      const run = vi.fn();
      const readDescriptor = createDescriptor({
        name: 'users.list',
        effect: 'read',
        schema: z.object({ limit: z.number().int().min(1) }),
        run,
      });
      const byName = new Map<string, ActionDescriptor>([['users.list', readDescriptor]]);

      const outcome = await executeReadOnlyTool(byName, {
        toolCallId: 'tc-3',
        toolName: 'users.list',
        input: { limit: 0 },
      });

      expect(outcome).toEqual({
        ok: false,
        result: { error: 'Invalid tool input' },
      });
      expect(run).not.toHaveBeenCalled();
    });

    it('executes validated read tool and strips sensitive output keys', async () => {
      const run = vi.fn().mockResolvedValue({
        response: 'success',
        data: { count: 4, secret: 'do-not-leak' },
        internalToken: 'hide-me',
      });
      const readDescriptor = createDescriptor({
        name: 'users.list',
        effect: 'read',
        schema: z.object({ limit: z.number().int().min(1).default(10) }),
        sensitive: { input: [], output: ['secret', 'internalToken'] },
        run,
      });
      const byName = new Map<string, ActionDescriptor>([['users.list', readDescriptor]]);

      const outcome = await executeReadOnlyTool(byName, {
        toolCallId: 'tc-4',
        toolName: 'users.list',
        input: {},
      });

      expect(run).toHaveBeenCalledWith({ limit: 10 });
      expect(outcome).toEqual({
        ok: true,
        result: {
          response: 'success',
          data: { count: 4 },
        },
      });
    });

    it('returns a safe error when descriptor.run throws', async () => {
      const readDescriptor = createDescriptor({
        name: 'users.list',
        effect: 'read',
        run: async () => {
          throw new Error('database connection secret');
        },
      });
      const byName = new Map<string, ActionDescriptor>([['users.list', readDescriptor]]);

      const outcome = await executeReadOnlyTool(byName, {
        toolCallId: 'tc-5',
        toolName: 'users.list',
        input: {},
      });

      expect(outcome).toEqual({
        ok: false,
        result: { error: 'Tool execution failed' },
      });
    });
  });
});
