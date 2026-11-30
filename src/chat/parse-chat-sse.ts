import { z } from 'zod';
import type { SensitiveOutputItem } from './action-tools';
import { SECURE_CARD_KINDS } from './secure-cards';
import type { SecureCardKind } from './secure-cards';

// Execution status reported for a tool call during a chat stream.
export type ChatToolStatus = 'running' | 'done' | 'error' | 'pending_confirmation';

// Discriminated union of all SSE events emitted by POST /api/extensions/agent/chat.
export type AgentChatSseEvent =
  | {
      event: 'conversation';
      data: {
        conversationId: string;
        title: string;
        provider: string;
        model: string;
      };
    }
  | { event: 'text-delta'; data: { delta: string } }
  | {
      event: 'tool-status';
      data: {
        toolCallId: string;
        toolName: string;
        // Original action name; absent when the tool is not in the catalog.
        actionName?: string;
        status: ChatToolStatus;
      };
    }
  | {
      event: 'confirmation-required';
      data: {
        pendingActionId: string;
        toolCallId: string;
        actionName: string;
        input: Record<string, unknown>;
        expiresAt: string;
      };
    }
  | {
      event: 'sensitive-output';
      data: {
        toolCallId: string;
        actionName: string;
        items: SensitiveOutputItem[];
      };
    }
  | { event: 'secure-card'; data: { toolCallId: string; card: SecureCardKind } }
  | { event: 'error'; data: { code: string } }
  | {
      event: 'done';
      data: { conversationId: string; messageId: string; telemetryTurnId?: string };
    };

// Matches a blank-line SSE frame separator for both LF and CRLF streams.
const SSE_FRAME_DELIMITER = /\r?\n\r?\n/;

// Matches a single line break inside an SSE frame.
const SSE_LINE_DELIMITER = /\r?\n/;

// Zod schema for `conversation` SSE event data.
const conversationDataSchema = z.object({
  conversationId: z.string().min(1),
  title: z.string(),
  provider: z.string().min(1),
  model: z.string().min(1),
});

// Zod schema for `text-delta` SSE event data.
const textDeltaDataSchema = z.object({
  delta: z.string(),
});

// Zod schema for `tool-status` SSE event data.
const toolStatusDataSchema = z.object({
  toolCallId: z.string().min(1),
  toolName: z.string().min(1),
  actionName: z.string().min(1).optional(),
  status: z.enum(['running', 'done', 'error', 'pending_confirmation']),
});

// Zod schema for `confirmation-required` SSE event data.
const confirmationRequiredDataSchema = z.object({
  pendingActionId: z.string().min(1),
  toolCallId: z.string().min(1),
  actionName: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
  expiresAt: z.string().min(1),
});

// Zod schema for `sensitive-output` SSE event data.
const sensitiveOutputDataSchema = z.object({
  toolCallId: z.string().min(1),
  actionName: z.string().min(1),
  items: z.array(
    z.object({
      key: z.string().min(1),
      value: z.string(),
    }),
  ),
});

// Zod schema for `secure-card` SSE event data.
const secureCardDataSchema = z.object({
  toolCallId: z.string().min(1),
  card: z.enum(SECURE_CARD_KINDS),
});

// Zod schema for `error` SSE event data.
const errorDataSchema = z.object({
  code: z.string().min(1),
});

// Zod schema for `done` SSE event data.
const doneDataSchema = z.object({
  conversationId: z.string().min(1),
  messageId: z.string().min(1),
  telemetryTurnId: z
    .string()
    .regex(/^[a-f0-9]{32}$/)
    .optional(),
});

/**
 * Parses and validates a single raw SSE frame emitted by POST /api/extensions/agent/chat,
 * returning null for comments, blank frames, unknown events, or malformed payloads.
 */
export function parseChatSseFrame(rawFrame: string): AgentChatSseEvent | null {
  const lines = rawFrame.split(SSE_LINE_DELIMITER);
  let eventName = '';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.length === 0 || line.startsWith(':')) {
      // Ignore empty lines and SSE comment lines.
    } else if (line.startsWith('event:')) {
      eventName = line.slice('event:'.length).trim();
    } else if (line.startsWith('data:')) {
      const value = line.slice('data:'.length);
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
    }
  }

  if (eventName.length === 0 || dataLines.length === 0) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(dataLines.join('\n'));
  } catch {
    return null;
  }

  if (eventName === 'conversation') {
    const parsed = conversationDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'conversation', data: parsed.data } : null;
  }

  if (eventName === 'text-delta') {
    const parsed = textDeltaDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'text-delta', data: parsed.data } : null;
  }

  if (eventName === 'tool-status') {
    const parsed = toolStatusDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'tool-status', data: parsed.data } : null;
  }

  if (eventName === 'confirmation-required') {
    const parsed = confirmationRequiredDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'confirmation-required', data: parsed.data } : null;
  }

  if (eventName === 'sensitive-output') {
    const parsed = sensitiveOutputDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'sensitive-output', data: parsed.data } : null;
  }

  if (eventName === 'secure-card') {
    const parsed = secureCardDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'secure-card', data: parsed.data } : null;
  }

  if (eventName === 'error') {
    const parsed = errorDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'error', data: parsed.data } : null;
  }

  if (eventName === 'done') {
    const parsed = doneDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'done', data: parsed.data } : null;
  }

  return null;
}

/**
 * Incrementally parses Server-Sent Events emitted by POST /api/extensions/agent/chat
 * across arbitrary UTF-8 chunk boundaries with LF or CRLF line endings.
 */
export async function* parseChatSseStream(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<AgentChatSseEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    let readResult = await reader.read();
    while (!readResult.done) {
      buffer += decoder.decode(readResult.value, { stream: true });

      let match = SSE_FRAME_DELIMITER.exec(buffer);
      while (match !== null) {
        const rawFrame = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        const parsedEvent = parseChatSseFrame(rawFrame);
        if (parsedEvent !== null) {
          yield parsedEvent;
        }
        match = SSE_FRAME_DELIMITER.exec(buffer);
      }

      readResult = await reader.read();
    }

    buffer += decoder.decode();
    if (buffer.trim().length > 0) {
      const trailingEvent = parseChatSseFrame(buffer);
      if (trailingEvent !== null) {
        yield trailingEvent;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
