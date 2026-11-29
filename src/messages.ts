import type { Locale } from '@/lib/i18n/locale';
import en from '../messages/en.json';
import es from '../messages/es.json';

// Every plugin message has an equivalent in both languages.
export type AgentMessages = typeof en;

// A typed catalog keeps plugin copy separate from the host's messages.
export const agentMessages = { en, es } satisfies Record<Locale, AgentMessages>;
