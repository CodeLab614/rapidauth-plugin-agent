import type { ActionDescriptor } from '@/lib/action-catalog/types';

/**
 * Returns the original action name (for example `users.list`) of a provider-safe
 * tool name so the UI can show a readable label, or an empty object when the
 * tool is unknown. The result is meant to be spread into SSE events and traces.
 */
export function withActionName(
  byName: ReadonlyMap<string, ActionDescriptor>,
  toolName: string,
): { actionName?: string } {
  const descriptor = byName.get(toolName);
  return descriptor ? { actionName: descriptor.name } : {};
}
