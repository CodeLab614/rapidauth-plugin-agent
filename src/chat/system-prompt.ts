import type { ActionRole } from '@/lib/action-catalog/types';
import type { Locale } from '@/lib/i18n/locale';

// Inputs used to compose the system prompt for an agent chat turn.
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
 * matching, read and write tool usage, parameter clarification, truthfulness,
 * and confirmation-required action handoff.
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
    `Always reply in the language of the user's most recent message, even when earlier messages in this conversation used another language: if the user switches language, switch with them in that same reply. When the latest message does not show a clear language (for example a short acknowledgement, a name or an email address), reply in ${defaultLanguage}.`,
    'Use the provided read and write tools from your tool catalog to inspect live application data and perform actions allowed for this user.',
    'When required parameters are missing or ambiguous, ask concise follow-up questions instead of guessing values.',
    'Never fabricate metrics, counts, or records. If a tool fails or does not cover the requested action, state that clearly.',
    'When a tool returns { status: "confirmation_required" }, briefly inform the user that the action is waiting for their explicit confirmation on the card, and never claim it has already run.',
  ].join(' ');
}
