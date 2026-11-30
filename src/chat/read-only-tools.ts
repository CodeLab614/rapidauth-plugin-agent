import { z } from 'zod';
import { getActionCatalog } from '@/lib/action-catalog/get-action-catalog';
import type { ActionDescriptor, ActionRole } from '@/lib/action-catalog/types';
import type { ChatToolCall, ChatToolDefinition } from '../gateway/chat-stream';
import { toProviderToolName } from './to-provider-tool-name';

// Maximum number of consecutive model-tool execution rounds allowed per chat turn.
export const MAX_TOOL_ROUNDS = 5;

// Fallback JSON Schema used when a Zod schema cannot be serialized cleanly.
const FALLBACK_INPUT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {},
};

// Sanitized audit entry recorded when a read-only tool runs during an assistant turn.
export interface ToolTraceEntry {
  toolCallId: string;
  toolName: string;
  // Original action name (for example `users.list`); absent in traces saved before 0.6.0.
  actionName?: string;
  ok: boolean;
  // The action is waiting for the user's confirmation on its card (it has not run).
  pendingConfirmation?: boolean;
}

// Read-only tool definitions sent to the gateway paired with their lookup map.
export interface ReadOnlyToolCatalog {
  definitions: ChatToolDefinition[];
  byName: ReadonlyMap<string, ActionDescriptor>;
}

// Result returned after validating and executing a read-only action descriptor.
export interface ExecutedReadOnlyToolResult {
  ok: boolean;
  result: unknown;
}

/**
 * Checks whether an unknown value is a non-null plain record (excluding arrays).
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Returns a shallow copy of a plain record omitting every key present in sensitiveSet.
 */
function omitSensitiveKeys(
  record: Record<string, unknown>,
  sensitiveSet: ReadonlySet<string>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(record)) {
    if (!sensitiveSet.has(key)) {
      sanitized[key] = entryValue;
    }
  }
  return sanitized;
}

/**
 * Strips sensitive keys from a plain object's top level and from a nested `data`
 * plain object (such as `{ success, data }` or `{ response, data }`) without
 * mutating the original value.
 */
export function stripSensitiveKeys(value: unknown, sensitiveKeys: readonly string[]): unknown {
  if (sensitiveKeys.length === 0 || !isPlainObject(value)) {
    return value;
  }

  const sensitiveSet = new Set(sensitiveKeys);
  const sanitized = omitSensitiveKeys(value, sensitiveSet);

  if (isPlainObject(sanitized.data)) {
    sanitized.data = omitSensitiveKeys(sanitized.data, sensitiveSet);
  }

  return sanitized;
}

/**
 * Converts a descriptor's Zod input schema to JSON Schema with a safe object fallback.
 */
function toToolInputSchema(schema: z.ZodType): Record<string, unknown> {
  try {
    return z.toJSONSchema(schema, { unrepresentable: 'any' });
  } catch {
    return { ...FALLBACK_INPUT_SCHEMA };
  }
}

/**
 * Builds the read-only tool catalog offered to the model for the user's catalog role,
 * excluding every write descriptor and converting Zod schemas into JSON Schema.
 */
export function getReadOnlyToolCatalog(
  role: ActionRole,
  descriptors?: readonly ActionDescriptor[],
): ReadOnlyToolCatalog {
  const source = descriptors ?? getActionCatalog(role);
  const definitions: ChatToolDefinition[] = [];
  const byName = new Map<string, ActionDescriptor>();

  for (const descriptor of source) {
    if (descriptor.effect === 'read') {
      // Providers reject dots in tool names, so the model sees a safe name mapped back here.
      const toolName = toProviderToolName(descriptor.name, new Set(byName.keys()));
      definitions.push({
        name: toolName,
        description: descriptor.description,
        inputSchema: toToolInputSchema(descriptor.schema),
      });
      byName.set(toolName, descriptor);
    }
  }

  return { definitions, byName };
}

/**
 * Validates and executes a single read-only tool call, stripping sensitive output keys
 * and converting unknown tools, write tools, invalid inputs, or runtime errors into
 * safe structured tool error results.
 */
export async function executeReadOnlyTool(
  byName: ReadonlyMap<string, ActionDescriptor>,
  call: ChatToolCall,
): Promise<ExecutedReadOnlyToolResult> {
  const descriptor = byName.get(call.toolName);
  if (!descriptor) {
    return { ok: false, result: { error: 'Unknown tool' } };
  }

  if (descriptor.effect !== 'read') {
    return { ok: false, result: { error: 'Write tools are not permitted' } };
  }

  const parsed = descriptor.schema.safeParse(call.input);
  if (!parsed.success) {
    return { ok: false, result: { error: 'Invalid tool input' } };
  }

  try {
    const rawResult = await descriptor.run(parsed.data);
    return {
      ok: true,
      result: stripSensitiveKeys(rawResult, descriptor.sensitive.output),
    };
  } catch {
    return { ok: false, result: { error: 'Tool execution failed' } };
  }
}
