import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GatewayConfigResult } from '../gateway/config';
import { createTurnTelemetry, sendConfirmationTelemetry } from './turn-telemetry';

const mocks = vi.hoisted(() => ({ sendTelemetryEvents: vi.fn() }));

vi.mock('../gateway/telemetry', () => ({ sendTelemetryEvents: mocks.sendTelemetryEvents }));

// Configured gateway fixture used to validate telemetry event submissions.
const gateway: GatewayConfigResult = {
  configured: true,
  config: {
    baseUrl: 'https://gateway.example.com',
    token: 'gateway-token-with-more-than-16-characters',
    publicKeyPem: '',
    keyFingerprint: 'a'.repeat(64),
  },
};

describe('chat/turn-telemetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sendTelemetryEvents.mockResolvedValue(undefined);
  });

  it('generates a trace id, hashes the user id, measures rounds and tools, then submits summary', () => {
    let now = 1000;
    const telemetry = createTurnTelemetry({
      sessionId: 'conversation-1',
      userId: 'user-internal-id',
      locale: 'es',
      now: () => now,
    });

    expect(telemetry.turnId).toMatch(/^[a-f0-9]{32}$/);
    expect(telemetry.nextRoundContext()).toEqual({
      turnId: telemetry.turnId,
      sessionId: 'conversation-1',
      userId: createHash('sha256').update('user-internal-id').digest('hex'),
      pluginVersion: '0.8.0',
      locale: 'es',
      round: 0,
    });
    expect(telemetry.nextRoundContext().round).toBe(1);
    expect(telemetry.rounds).toBe(2);
    const toolStartedAt = new Date(1500);
    now = 1750;
    telemetry.recordTool('call-1', 'users.list', 'executed', toolStartedAt);
    now = 2200;

    telemetry.sendSummary(gateway, { aborted: false });

    expect(mocks.sendTelemetryEvents).toHaveBeenCalledWith(gateway, {
      turnId: telemetry.turnId,
      sessionId: 'conversation-1',
      userId: createHash('sha256').update('user-internal-id').digest('hex'),
      events: [
        {
          type: 'tool',
          toolCallId: 'call-1',
          actionName: 'users.list',
          startedAt: toolStartedAt.toISOString(),
          durationMs: 250,
          outcome: 'executed',
        },
        {
          type: 'turn',
          totalMs: 1200,
          rounds: 2,
          toolCalls: 1,
          aborted: false,
        },
      ],
    });
  });

  it('records all outcomes and chunks batches while preserving optional error codes', () => {
    let now = 0;
    const telemetry = createTurnTelemetry({
      sessionId: 'conversation-2',
      userId: 'user-2',
      locale: 'en',
      now: () => now,
    });
    const outcomes = [
      'executed',
      'failed',
      'confirmation_required',
      'card_opened',
      'not_allowed',
    ] as const;
    for (let index = 0; index < 51; index += 1) {
      now += 10;
      telemetry.recordTool(`call-${index}`, 'users.action', outcomes[index % outcomes.length]);
    }

    telemetry.sendSummary(gateway, { aborted: true, errorCode: 'GATEWAY_UNREACHABLE' });

    expect(mocks.sendTelemetryEvents).toHaveBeenCalledTimes(2);
    const [[, firstBatch], [, secondBatch]] = mocks.sendTelemetryEvents.mock.calls;
    expect(firstBatch.events).toHaveLength(50);
    expect(secondBatch.events).toEqual([
      expect.objectContaining({ type: 'tool', toolCallId: 'call-50' }),
      {
        type: 'turn',
        totalMs: 510,
        rounds: 0,
        toolCalls: 51,
        aborted: true,
        errorCode: 'GATEWAY_UNREACHABLE',
      },
    ]);
  });

  it('sends later confirmation outcomes with a hashed user identifier', () => {
    sendConfirmationTelemetry(gateway, {
      userId: 'user-3',
      sessionId: 'conversation-3',
      turnId: 'f'.repeat(32),
      toolCallId: 'call-confirm',
      actionName: 'users.delete',
      outcome: 'cancelled',
      decidedAt: new Date('2026-11-30T12:00:00.000Z'),
    });

    expect(mocks.sendTelemetryEvents).toHaveBeenCalledWith(gateway, {
      turnId: 'f'.repeat(32),
      sessionId: 'conversation-3',
      userId: createHash('sha256').update('user-3').digest('hex'),
      events: [
        {
          type: 'confirmation',
          toolCallId: 'call-confirm',
          actionName: 'users.delete',
          outcome: 'cancelled',
          decidedAt: '2026-11-30T12:00:00.000Z',
        },
      ],
    });

    sendConfirmationTelemetry(gateway, {
      userId: 'user-4',
      sessionId: 'conversation-4',
      turnId: '1'.repeat(32),
      toolCallId: 'call-confirm-2',
      actionName: 'users.update',
      outcome: 'failed',
    });
    const [, defaultTimestampPayload] = mocks.sendTelemetryEvents.mock.calls[1];
    expect(defaultTimestampPayload.events[0].decidedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
