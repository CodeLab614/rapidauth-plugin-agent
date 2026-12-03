import { z } from 'zod';
import { getActionCatalog } from '@/lib/action-catalog/get-action-catalog';
import { needsConfirmation } from '@/lib/action-catalog/needs-confirmation';
import type { ActionDescriptor, ActionRole } from '@/lib/action-catalog/types';
import type { ChatToolCall, ChatToolDefinition } from '../gateway/chat-stream';
import { stripSensitiveKeys } from './read-only-tools';
import { toProviderToolName } from './to-provider-tool-name';

// Lifetime of a pending confirmation card before it expires (15 minutes).
export const PENDING_ACTION_TTL_MS = 15 * 60 * 1000;

// Fallback JSON Schema used when a Zod schema cannot be serialized cleanly.
const FALLBACK_INPUT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {},
};

// One sensitive output field extracted from an action result for browser-only display.
export interface SensitiveOutputItem {
  key: string;
  value: string;
}

// Sanitized tool result separated from any browser-only sensitive output fields.
export interface ExtractedSensitiveOutput {
  sanitized: unknown;
  sensitiveOutputs: SensitiveOutputItem[];
}

// Tool definitions exposed to the gateway paired with their server-side descriptor map.
export interface AgentToolCatalog {
  definitions: ChatToolDefinition[];
  byName: ReadonlyMap<string, ActionDescriptor>;
}

// Result of preparing or executing one model-requested tool call.
export type ToolCallOutcome =
  | {
      kind: 'confirmation_required';
      actionName: string;
      description: string;
      validatedInput: Record<string, unknown>;
    }
  | {
      kind: 'executed';
      ok: boolean;
      result: unknown;
      sensitiveOutputs: SensitiveOutputItem[];
    };

/**
 * Checks whether an unknown value is a non-null plain record (excluding arrays).
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Converts a scalar sensitive value (non-empty string, number, or boolean) to string,
 * returning null for empty strings or non-scalar values.
 */
function toSensitiveString(value: unknown): string | null {
  if (typeof value === 'string') {
    return value.length > 0 ? value : null;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return null;
}

/**
 * Collects matching scalar sensitive entries from one plain record.
 */
function collectSensitiveEntries(
  record: Record<string, unknown>,
  sensitiveSet: ReadonlySet<string>,
  target: SensitiveOutputItem[],
): void {
  for (const [key, entryValue] of Object.entries(record)) {
    if (sensitiveSet.has(key)) {
      const formatted = toSensitiveString(entryValue);
      if (formatted !== null) {
        target.push({ key, value: formatted });
      }
    }
  }
}

/**
 * Extracts sensitive output fields from a plain result's top level and nested `data`
 * plain object while returning a sanitized copy with all matching keys stripped and
 * without mutating the original result.
 */
export function extractSensitiveOutput(
  rawResult: unknown,
  sensitiveKeys: readonly string[],
): ExtractedSensitiveOutput {
  if (sensitiveKeys.length === 0 || !isPlainObject(rawResult)) {
    return { sanitized: rawResult, sensitiveOutputs: [] };
  }

  const sensitiveSet = new Set(sensitiveKeys);
  const sensitiveOutputs: SensitiveOutputItem[] = [];

  collectSensitiveEntries(rawResult, sensitiveSet, sensitiveOutputs);
  if (!sensitiveSet.has('data') && isPlainObject(rawResult.data)) {
    collectSensitiveEntries(rawResult.data, sensitiveSet, sensitiveOutputs);
  }

  return {
    sanitized: stripSensitiveKeys(rawResult, sensitiveKeys),
    sensitiveOutputs,
  };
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
 * Builds the agent tool catalog for the user's catalog role, including both read and
 * write actions while excluding any descriptor with sensitive inputs so secrets or
 * file uploads never enter the chat prompt.
 */
export function getAgentToolCatalog(
  role: ActionRole,
  descriptors?: readonly ActionDescriptor[],
): AgentToolCatalog {
  const source = [...(descriptors ?? getActionCatalog(role))].sort((left, right) => {
    if (left.name < right.name) {
      return -1;
    }
    return left.name > right.name ? 1 : 0;
  });
  const definitions: ChatToolDefinition[] = [];
  const byName = new Map<string, ActionDescriptor>();

  for (const descriptor of source) {
    if (descriptor.sensitive.input.length === 0) {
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
 * Validates one model tool call, gates actions requiring explicit user confirmation
 * without executing them, or executes non-confirming actions with strict sensitive
 * output isolation.
 */
export async function prepareOrExecuteToolCall(
  byName: ReadonlyMap<string, ActionDescriptor>,
  call: ChatToolCall,
): Promise<ToolCallOutcome> {
  const descriptor = byName.get(call.toolName);
  if (!descriptor || descriptor.sensitive.input.length > 0) {
    return {
      kind: 'executed',
      ok: false,
      result: { error: 'Tool not allowed' },
      sensitiveOutputs: [],
    };
  }

  const parsed = descriptor.schema.safeParse(call.input);
  if (!parsed.success) {
    return {
      kind: 'executed',
      ok: false,
      result: { error: 'Invalid tool input' },
      sensitiveOutputs: [],
    };
  }

  if (needsConfirmation(descriptor, parsed.data)) {
    return {
      kind: 'confirmation_required',
      actionName: descriptor.name,
      description: descriptor.description,
      validatedInput: isPlainObject(parsed.data) ? parsed.data : {},
    };
  }

  try {
    const rawResult = await descriptor.run(parsed.data);
    const { sanitized, sensitiveOutputs } = extractSensitiveOutput(
      rawResult,
      descriptor.sensitive.output,
    );
    return {
      kind: 'executed',
      ok: true,
      result: sanitized,
      sensitiveOutputs,
    };
  } catch {
    return {
      kind: 'executed',
      ok: false,
      result: { error: 'Tool execution failed' },
      sensitiveOutputs: [],
    };
  }
}
