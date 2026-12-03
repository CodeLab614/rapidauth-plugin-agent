import type { ActionRole } from '@/lib/action-catalog/types';
import type { Locale } from '@/lib/i18n/locale';

// Inputs used to compose the system prompt for an agent chat turn.
export interface AgentSystemPromptOptions {
  locale: Locale;
  role: ActionRole;
  userName?: string | null;
  // The account is an admin that RapidAuth limits to user actions until 2FA is on.
  adminNeedsTwoFactor?: boolean;
  // Two-step verification is on for the account, read fresh from the database every turn.
  twoFactorEnabled?: boolean;
}

// Fixed instructions and the live user-specific context sent to a chat gateway.
export interface AgentSystemPrompt {
  system: string;
  systemContext: string;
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
  adminNeedsTwoFactor = false,
  twoFactorEnabled = false,
}: AgentSystemPromptOptions): AgentSystemPrompt {
  const replyLanguage = REPLY_LANGUAGE_BY_LOCALE[locale];
  const trimmedName = userName?.trim() ?? '';
  let userLine =
    trimmedName.length > 0
      ? `Current user: ${trimmedName} (role: ${role}).`
      : `Current user role: ${role}.`;
  if (adminNeedsTwoFactor) {
    userLine = `Current user: ${trimmedName || 'an administrator'}. Their account role is admin, but RapidAuth grants admin actions only after they turn on two-factor authentication in Profile > Security, so for now you only have the actions of a regular user. When they ask for something that needs admin access (for example listing or managing users), say exactly that and point them to Profile > Security; never say their role is user.`;
  }

  const securityLine = twoFactorEnabled
    ? 'Account security right now: two-step verification is ON. This is the live state and overrides anything said earlier in the conversation. For an account whose role is admin, having it on is what grants the admin actions.'
    : 'Account security right now: two-step verification is OFF. This is the live state and overrides anything said earlier in the conversation.';

  const system = [
    'You are the RapidAuth dashboard AI assistant.',
    'Use the provided read and write tools from your tool catalog to inspect live application data and perform actions allowed for this user.',
    'When required parameters are missing or ambiguous, ask concise follow-up questions instead of guessing values.',
    'Never fabricate metrics, counts, or records. If a tool fails or does not cover the requested action, state that clearly.',
    'You cannot open screens or navigate the dashboard. When the user asks to open, show or go to a section (for example Users, Monitor or Activity), never claim to navigate or open it: use the read tools and present the data in the chat instead. Prefer Markdown tables for lists of records with a few key columns rather than every field, and bullet lists for summaries, and keep it short. If no tool covers the section, say so.',
    'To turn two-step verification on or off, change the password, upload an avatar or delete the account, call the matching ui_ tool from your tool list, which opens a secure card in the chat, and never ask the user to type passwords, codes or files in the chat. Your tool list only has the cards that apply to the account right now.',
    'Open a secure card only when the latest user message asks for that change. Never reopen a card because an earlier message mentioned it: an earlier card may already be finished, and the account security line in the user context tells you the result.',
    'When a tool returns { status: "confirmation_required" }, briefly inform the user that the action is waiting for their explicit confirmation on the card, and never claim it has already run.',
  ].join(' ');

  const systemContext = [
    userLine,
    securityLine,
    `Always reply in ${replyLanguage}, the language saved in the user's RapidAuth profile, whatever language the user writes in and whatever language earlier replies in this conversation used. Keep names, email addresses, IDs and quoted data exactly as they are.`,
  ].join(' ');

  return { system, systemContext };
}
