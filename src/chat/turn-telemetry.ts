import { createHash, randomBytes } from 'node:crypto';
import pluginManifest from '../../plugin.json';
import type { GatewayConfigResult } from '../gateway/config';
import type { ChatTelemetryContext, TelemetryEvent } from '../gateway/contract';
import { sendTelemetryEvents } from '../gateway/telemetry';

// Plugin version read directly from the installed plugin manifest.
const PLUGIN_VERSION = pluginManifest.version;

// Minimal values used to create a privacy-safe per-turn telemetry context.
export interface TurnTelemetryInput {
  sessionId: string;
  userId: string;
  locale: 'en' | 'es';
  performanceEnabled?: boolean;
  startedAtMs?: number;
  now?: () => number;
}

// Outcome recorded for a single model-requested tool invocation.
export type TurnToolOutcome =
  'executed' | 'failed' | 'confirmation_required' | 'card_opened' | 'not_allowed';

// Recorder and context used throughout one streamed chat turn.
export interface TurnTelemetry {
  turnId: string;
  rounds: number;
  nextRoundContext(): ChatTelemetryContext;
  recordTool(
    toolCallId: string,
    actionName: string,
    outcome: TurnToolOutcome,
    startedAt?: Date,
    effect?: 'read' | 'write',
  ): void;
  recordFirstText(): void;
  sendSummary(
    gateway: GatewayConfigResult,
    options: { aborted: boolean; errorCode?: string },
  ): void;
}

// Creates a 32-character lowercase hexadecimal trace identifier.
function createTurnId(): string {
  return randomBytes(16).toString('hex');
}

// Hashes the internal user identifier before it leaves the RapidAuth host.
function hashUserId(userId: string): string {
  return createHash('sha256').update(userId).digest('hex');
}

/**
 * Creates per-turn context, measures tool outcomes, and sends the final event
 * batch in the background without delaying the chat response.
 */
export function createTurnTelemetry(input: TurnTelemetryInput): TurnTelemetry {
  const now = input.now ?? Date.now;
  const startedAtMs = input.startedAtMs ?? now();
  const performanceEnabled = input.performanceEnabled === true;
  const turnId = createTurnId();
  const toolEvents: TelemetryEvent[] = [];
  let firstTextMs: number | undefined;
  const common = {
    turnId,
    sessionId: input.sessionId,
    userId: hashUserId(input.userId),
    pluginVersion: PLUGIN_VERSION,
    locale: input.locale,
  } as const;
  let rounds = 0;

  return {
    turnId,
    get rounds() {
      return rounds;
    },
    nextRoundContext() {
      const round = rounds;
      rounds += 1;
      return { ...common, round };
    },
    recordTool(toolCallId, actionName, outcome, toolStartedAt, effect) {
      const start = toolStartedAt ?? new Date(now());
      toolEvents.push({
        type: 'tool',
        toolCallId,
        actionName,
        startedAt: start.toISOString(),
        durationMs: Math.max(0, now() - start.getTime()),
        outcome,
        ...(performanceEnabled && effect ? { effect } : {}),
      });
    },
    recordFirstText() {
      if (performanceEnabled && firstTextMs === undefined) {
        firstTextMs = Math.max(0, Math.floor(now() - startedAtMs));
      }
    },
    sendSummary(gateway, options) {
      const turnEvent: TelemetryEvent = {
        type: 'turn',
        totalMs: Math.max(0, now() - startedAtMs),
        rounds,
        toolCalls: toolEvents.filter((event) => event.type === 'tool').length,
        aborted: options.aborted,
        ...(performanceEnabled && firstTextMs !== undefined ? { firstTextMs } : {}),
        ...(options.errorCode ? { errorCode: options.errorCode } : {}),
      };
      const events = [...toolEvents, turnEvent];
      for (let index = 0; index < events.length; index += 50) {
        const batch = events.slice(index, index + 50);
        void sendTelemetryEvents(gateway, {
          turnId,
          sessionId: input.sessionId,
          userId: common.userId,
          events: batch,
        });
      }
    },
  };
}

/**
 * Reports a later confirmation decision against its originating turn without
 * waiting for the gateway or exposing the user's internal identifier.
 */
export function sendConfirmationTelemetry(
  gateway: GatewayConfigResult,
  input: {
    userId: string;
    sessionId: string;
    turnId: string;
    toolCallId: string;
    actionName: string;
    outcome: 'confirmed' | 'cancelled' | 'failed' | 'expired';
    decidedAt?: Date;
  },
): void {
  void sendTelemetryEvents(gateway, {
    turnId: input.turnId,
    sessionId: input.sessionId,
    userId: hashUserId(input.userId),
    events: [
      {
        type: 'confirmation',
        toolCallId: input.toolCallId,
        actionName: input.actionName,
        outcome: input.outcome,
        decidedAt: (input.decidedAt ?? new Date()).toISOString(),
      },
    ],
  });
}
