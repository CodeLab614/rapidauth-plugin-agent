import { z } from 'zod';
import type { GatewayConfig } from './config';
import { gatewayErrorCodeSchema, gatewayErrorSchema } from './contract';
import type {
  AgentProvider,
  ChatTelemetryContext,
  GatewayErrorCode,
  ReasoningEffort,
} from './contract';

// One tool invocation requested by the model during a streaming turn.
export interface ChatToolCall {
  toolCallId: string;
  toolName: string;
  input: Record<string, unknown>;
}

// One conversation message sent in a POST /v1/chat/stream request.
export type ChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ChatToolCall[] }
  | { role: 'tool'; toolCallId: string; toolName: string; result: unknown };

// Callable tool definition forwarded to POST /v1/chat/stream.
export interface ChatToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

// Request body sent to POST /v1/chat/stream on the agent gateway.
export interface ChatStreamRequest {
  provider: AgentProvider;
  encryptedKey: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
  system?: string;
  systemContext?: string;
  messages: ChatMessage[];
  tools?: ChatToolDefinition[];
  telemetry?: ChatTelemetryContext;
}

// Normalized finish reason emitted in the gateway SSE `finish` event.
export type ChatFinishReason = 'stop' | 'tool-calls' | 'length' | 'other';

// Token usage counters emitted in the gateway SSE `finish` event.
export interface ChatUsage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
}

// Optional elapsed-time measurements emitted with a completed gateway generation.
export interface ChatTimings {
  firstTokenMs: number;
  totalMs: number;
}

// Closed error code emitted when a chat stream fails before or during streaming.
export type ChatStreamErrorCode = GatewayErrorCode | 'GATEWAY_UNREACHABLE';

// Discriminated union of all SSE events yielded by streamChatWithGateway.
export type ChatSseEvent =
  | { event: 'text-delta'; data: { delta: string } }
  | { event: 'tool-call'; data: ChatToolCall }
  | {
      event: 'finish';
      data: { finishReason: ChatFinishReason; usage: ChatUsage; timings?: ChatTimings };
    }
  | { event: 'error'; data: { code: ChatStreamErrorCode; message: string } };

// Optional overrides for fetch implementation and cancellation signal.
export interface ChatStreamOptions {
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
}

// Matches a blank-line SSE frame delimiter with either LF or CRLF endings.
const SSE_FRAME_DELIMITER = /\r?\n\r?\n/;

// Matches single line breaks inside an SSE frame.
const SSE_LINE_DELIMITER = /\r?\n/;

// Zod schema for SSE `text-delta` event payloads.
const textDeltaDataSchema = z.object({
  delta: z.string(),
});

// Zod schema for SSE `tool-call` event payloads.
const toolCallDataSchema = z.object({
  toolCallId: z.string().min(1),
  toolName: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
});

// Zod schema for SSE `finish` event payloads.
const finishDataSchema = z.object({
  finishReason: z.enum(['stop', 'tool-calls', 'length', 'other']),
  usage: z.object({
    inputTokens: z.number(),
    outputTokens: z.number(),
    cachedInputTokens: z.number().optional(),
    cacheWriteTokens: z.number().optional(),
    reasoningTokens: z.number().optional(),
  }),
  timings: z
    .object({
      firstTokenMs: z.number(),
      totalMs: z.number(),
    })
    .optional(),
});

// Zod schema for SSE `error` event payloads.
const sseErrorDataSchema = z.object({
  code: gatewayErrorCodeSchema,
  message: z.string().min(1),
});

/**
 * Redacts any occurrence of sensitive gateway secrets from an upstream error message.
 */
function sanitizeErrorMessage(message: string, secrets: readonly string[]): string {
  let sanitized = message;
  for (const secret of secrets) {
    if (secret.length > 0 && sanitized.includes(secret)) {
      sanitized = sanitized.split(secret).join('[redacted]');
    }
  }
  return sanitized;
}

/**
 * Parses and validates one raw SSE frame into a typed ChatSseEvent, returning null
 * for comments, unknown events, or malformed payloads.
 */
function parseSseFrame(rawFrame: string, secrets: readonly string[]): ChatSseEvent | null {
  const lines = rawFrame.split(SSE_LINE_DELIMITER);
  let eventName = '';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.length === 0 || line.startsWith(':')) {
      // Ignore blank lines and SSE comment lines.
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

  if (eventName === 'text-delta') {
    const parsed = textDeltaDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'text-delta', data: parsed.data } : null;
  }

  if (eventName === 'tool-call') {
    const parsed = toolCallDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'tool-call', data: parsed.data } : null;
  }

  if (eventName === 'finish') {
    const parsed = finishDataSchema.safeParse(parsedJson);
    return parsed.success ? { event: 'finish', data: parsed.data } : null;
  }

  if (eventName === 'error') {
    const parsed = sseErrorDataSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return null;
    }
    return {
      event: 'error',
      data: {
        code: parsed.data.code,
        message: sanitizeErrorMessage(parsed.data.message, secrets),
      },
    };
  }

  return null;
}

/**
 * Maps a non-200 gateway response into a structured error event without leaking secrets.
 */
async function readGatewayErrorEvent(
  response: Response,
  secrets: readonly string[],
): Promise<ChatSseEvent> {
  try {
    const body: unknown = await response.json();
    const parsed = gatewayErrorSchema.safeParse(body);
    if (parsed.success) {
      return {
        event: 'error',
        data: {
          code: parsed.data.code,
          message: sanitizeErrorMessage(parsed.data.message, secrets),
        },
      };
    }
  } catch {
    // Fall through to GATEWAY_UNREACHABLE when error response body is not valid JSON.
  }

  return {
    event: 'error',
    data: {
      code: 'GATEWAY_UNREACHABLE',
      message: 'Gateway request failed',
    },
  };
}

/**
 * Streams a chat completion turn from POST /v1/chat/stream on the agent gateway,
 * parsing chunked UTF-8 SSE frames and normalizing transport or HTTP failures into
 * typed error events without ever leaking bearer tokens or encrypted keys.
 */
export async function* streamChatWithGateway(
  config: GatewayConfig,
  request: ChatStreamRequest,
  options?: ChatStreamOptions,
): AsyncGenerator<ChatSseEvent> {
  const fetchFn = options?.fetchFn ?? fetch;
  const secrets = [config.token, request.encryptedKey];

  let response: Response;
  try {
    response = await fetchFn(`${config.baseUrl}/v1/chat/stream`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        accept: 'text/event-stream',
      },
      body: JSON.stringify(request),
      signal: options?.signal,
    });
  } catch {
    yield {
      event: 'error',
      data: {
        code: 'GATEWAY_UNREACHABLE',
        message: 'Gateway request failed',
      },
    };
    return;
  }

  if (response.status !== 200) {
    yield await readGatewayErrorEvent(response, secrets);
    return;
  }

  if (!response.body) {
    yield {
      event: 'error',
      data: {
        code: 'GATEWAY_UNREACHABLE',
        message: 'Gateway response stream was empty',
      },
    };
    return;
  }

  const reader = response.body.getReader();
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
        const parsedEvent = parseSseFrame(rawFrame, secrets);
        if (parsedEvent !== null) {
          yield parsedEvent;
        }
        match = SSE_FRAME_DELIMITER.exec(buffer);
      }

      readResult = await reader.read();
    }

    buffer += decoder.decode();
    if (buffer.trim().length > 0) {
      const trailingEvent = parseSseFrame(buffer, secrets);
      if (trailingEvent !== null) {
        yield trailingEvent;
      }
    }
  } catch {
    yield {
      event: 'error',
      data: {
        code: 'GATEWAY_UNREACHABLE',
        message: 'Gateway stream interrupted',
      },
    };
  } finally {
    reader.releaseLock();
  }
}
