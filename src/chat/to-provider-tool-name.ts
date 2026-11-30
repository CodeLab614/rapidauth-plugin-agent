// Longest tool name every supported provider accepts (OpenAI allows 64; Anthropic 128).
export const MAX_PROVIDER_TOOL_NAME_LENGTH = 64;

// Characters every provider accepts in a tool name; anything else becomes `_`.
const UNSAFE_TOOL_NAME_CHARACTERS = /[^a-zA-Z0-9_-]/g;

/**
 * Turns an action name such as `users.list` into a tool name every AI provider
 * accepts (`users_list`): only letters, digits, `_` and `-`, at most 64
 * characters, and unique among the names already taken in the same catalog.
 * Anthropic and OpenAI reject the whole request when a tool name has a dot.
 */
export function toProviderToolName(actionName: string, taken: ReadonlySet<string>): string {
  const base =
    actionName.replace(UNSAFE_TOOL_NAME_CHARACTERS, '_').slice(0, MAX_PROVIDER_TOOL_NAME_LENGTH) ||
    'tool';
  if (!taken.has(base)) {
    return base;
  }
  let index = 2;
  let candidate = base;
  while (taken.has(candidate)) {
    const suffix = `_${index}`;
    candidate = `${base.slice(0, MAX_PROVIDER_TOOL_NAME_LENGTH - suffix.length)}${suffix}`;
    index += 1;
  }
  return candidate;
}
