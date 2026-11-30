import type { ActionRole } from '@/lib/action-catalog/types';
import type { Locale } from '@/lib/i18n/locale';

// Inputs used to compose the system prompt for an agent chat turn.
export interface AgentSystemPromptOptions {
  locale: Locale;
  role: ActionRole;
  userName?: string | null;
}

// Reply language for each locale saved on the user's profile (User.locale).
const REPLY_LANGUAGE_BY_LOCALE: Record<Locale, string> = {
  en: 'English',
  es: 'Spanish',
};

/**
 * Builds the concise English system prompt instructing the model to reply in
 * the user's profile language, read and write tool usage, parameter clarification, truthfulness,
 * and confirmation-required action handoff.
 */
export function buildAgentSystemPrompt({
  locale,
  role,
  userName,
}: AgentSystemPromptOptions): string {
  const replyLanguage = REPLY_LANGUAGE_BY_LOCALE[locale];
  const trimmedName = userName?.trim() ?? '';
  const userLine =
    trimmedName.length > 0
      ? `Current user: ${trimmedName} (role: ${role}).`
      : `Current user role: ${role}.`;

  return [
    'You are the RapidAuth dashboard AI assistant.',
    userLine,
    `Always reply in ${replyLanguage}, the language saved in the user's RapidAuth profile, whatever language the user writes in and whatever language earlier replies in this conversation used. Keep names, email addresses, IDs and quoted data exactly as they are.`,
    'Use the provided read and write tools from your tool catalog to inspect live application data and perform actions allowed for this user.',
    'When required parameters are missing or ambiguous, ask concise follow-up questions instead of guessing values.',
    'Never fabricate metrics, counts, or records. If a tool fails or does not cover the requested action, state that clearly.',
    'When a tool returns { status: "confirmation_required" }, briefly inform the user that the action is waiting for their explicit confirmation on the card, and never claim it has already run.',
  ].join(' ');
}
