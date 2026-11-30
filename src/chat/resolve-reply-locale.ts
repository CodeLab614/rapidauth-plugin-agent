import { resolveLocale, type Locale } from '@/lib/i18n/locale';

/**
 * Picks the language the agent replies in: the one saved on the user's profile
 * (User.locale), read fresh every turn so a change applies to the very next
 * reply, falling back to the request locale when the saved value is unknown.
 */
export function resolveReplyLocale(savedLocale: unknown, requestLocale: Locale): Locale {
  return resolveLocale(savedLocale, requestLocale);
}
