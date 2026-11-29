import type { ActionRole } from '@/lib/action-catalog/types';
import type { Locale } from '@/lib/i18n/locale';

// Inputs used to compose the system prompt for a read-only agent chat turn.
export interface AgentSystemPromptOptions {
  locale: Locale;
  role: ActionRole;
  userName?: string | null;
}

// Human-readable default reply language mapped from the active application locale.
const DEFAULT_LANGUAGE_BY_LOCALE: Record<Locale, string> = {
  en: 'English',
  es: 'Spanish',
};

/**
 * Builds the concise English system prompt instructing the model on language
 * matching, read-only tool usage, truthfulness, and classic dashboard handoff
 * for write requests.
 */
export function buildAgentSystemPrompt({
  locale,
  role,
  userName,
}: AgentSystemPromptOptions): string {
  const defaultLanguage = DEFAULT_LANGUAGE_BY_LOCALE[locale];
  const trimmedName = userName?.trim() ?? '';
  const userLine =
    trimmedName.length > 0
      ? `Current user: ${trimmedName} (role: ${role}).`
      : `Current user role: ${role}.`;

  return [
    'You are the RapidAuth dashboard AI assistant.',
    userLine,
    `Reply in the user's language, defaulting to ${defaultLanguage} when unclear.`,
    'Rely exclusively on the provided read-only tools for live application data, metrics, users, activity, and account records.',
    'Never fabricate metrics, counts, or records. If a tool fails or does not cover the requested information, state that clearly.',
    'You only have read-only access. When asked to create, update, or delete anything, explain politely that write actions can be done in the classic dashboard.',
  ].join(' ');
}
