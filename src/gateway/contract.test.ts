import { describe, expect, it } from 'vitest';

import {
  AGENT_PROVIDERS,
  extractApiKeyLast4,
  GATEWAY_ERROR_CODES,
  gatewayErrorCodeSchema,
  gatewayErrorSchema,
  gatewayHealthSchema,
  gatewayKeyTestSuccessSchema,
  gatewayTranscriptionSuccessSchema,
  MAX_TRANSCRIPTION_SECONDS,
  TRANSCRIPTION_SAMPLE_RATE,
  KEY_TRIAL_TTL_MS,
  MAX_API_KEY_LENGTH,
  plaintextApiKeySchema,
  providerModelSchema,
  agentProviderSchema,
  chatTelemetryContextSchema,
  telemetryEventsRequestSchema,
  telemetryScoreRequestSchema,
} from './contract';

describe('gateway/contract', () => {
  it('defines the closed provider list, error codes, and numeric limits', () => {
    expect(AGENT_PROVIDERS).toEqual(['anthropic', 'openai', 'google', 'openrouter']);
    expect(GATEWAY_ERROR_CODES).toEqual([
      'INVALID_REQUEST',
      'UNAUTHORIZED',
      'DECRYPT_FAILED',
      'INVALID_KEY',
      'PROVIDER_UNAVAILABLE',
      'AUDIO_TOO_LONG',
      'TRANSCRIPTION_UNAVAILABLE',
      'DICTATION_SESSION_NOT_FOUND',
    ]);
    expect(MAX_API_KEY_LENGTH).toBe(400);
    expect(KEY_TRIAL_TTL_MS).toBe(30 * 60 * 1000);
  });

  it('defines transcription limits and validates the transcription success payload', () => {
    expect(TRANSCRIPTION_SAMPLE_RATE).toBe(16_000);
    expect(MAX_TRANSCRIPTION_SECONDS).toBe(120);
    expect(
      gatewayTranscriptionSuccessSchema.parse({ ok: true, text: 'hi', engine: 'openai' }),
    ).toEqual({ ok: true, text: 'hi', engine: 'openai' });
    expect(gatewayTranscriptionSuccessSchema.safeParse({ ok: true, text: 'hi' }).success).toBe(
      false,
    );
    expect(
      gatewayTranscriptionSuccessSchema.safeParse({ ok: true, text: 'hi', engine: 'anthropic' })
        .success,
    ).toBe(false);
  });

  it('validates supported providers and rejects unknown providers', () => {
    for (const provider of AGENT_PROVIDERS) {
      expect(agentProviderSchema.parse(provider)).toBe(provider);
    }

    expect(agentProviderSchema.safeParse('mistral').success).toBe(false);
    expect(agentProviderSchema.safeParse('').success).toBe(false);
  });

  it('validates gateway error codes and structured error responses', () => {
    for (const code of GATEWAY_ERROR_CODES) {
      expect(gatewayErrorCodeSchema.parse(code)).toBe(code);
      expect(
        gatewayErrorSchema.parse({
          ok: false,
          code,
          message: 'Error detail',
        }),
      ).toEqual({
        ok: false,
        code,
        message: 'Error detail',
      });
    }

    expect(
      gatewayErrorSchema.safeParse({
        ok: true,
        code: 'INVALID_KEY',
        message: 'nope',
      }).success,
    ).toBe(false);
    expect(
      gatewayErrorSchema.safeParse({
        ok: false,
        code: 'UNKNOWN',
        message: 'nope',
      }).success,
    ).toBe(false);
    expect(
      gatewayErrorSchema.safeParse({
        ok: false,
        code: 'INVALID_KEY',
        message: '',
      }).success,
    ).toBe(false);
  });

  it('validates GET /v1/health payloads strictly', () => {
    const validFingerprint = 'a'.repeat(64);
    expect(
      gatewayHealthSchema.parse({
        ok: true,
        version: '0.1.0',
        keyFingerprint: validFingerprint,
      }),
    ).toEqual({
      ok: true,
      version: '0.1.0',
      keyFingerprint: validFingerprint,
    });

    // Reject uppercase hex, short fingerprints, empty version, and ok: false.
    expect(
      gatewayHealthSchema.safeParse({
        ok: true,
        version: '0.1.0',
        keyFingerprint: 'A'.repeat(64),
      }).success,
    ).toBe(false);
    expect(
      gatewayHealthSchema.safeParse({
        ok: true,
        version: '0.1.0',
        keyFingerprint: 'a'.repeat(63),
      }).success,
    ).toBe(false);
    expect(
      gatewayHealthSchema.safeParse({
        ok: true,
        version: '',
        keyFingerprint: validFingerprint,
      }).success,
    ).toBe(false);
    expect(
      gatewayHealthSchema.safeParse({
        ok: false,
        version: '0.1.0',
        keyFingerprint: validFingerprint,
      }).success,
    ).toBe(false);
  });

  it('validates provider models and POST /v1/keys/test success responses', () => {
    const model = {
      id: 'claude-3-7-sonnet-20250219',
      name: 'Claude 3.7 Sonnet',
    };
    expect(providerModelSchema.parse(model)).toEqual(model);
    expect(providerModelSchema.safeParse({ id: '', name: 'Test' }).success).toBe(false);
    expect(providerModelSchema.safeParse({ id: 'gpt-4o', name: '' }).success).toBe(false);

    expect(
      gatewayKeyTestSuccessSchema.parse({
        ok: true,
        models: [model],
      }),
    ).toEqual({
      ok: true,
      models: [model],
    });
    expect(gatewayKeyTestSuccessSchema.parse({ ok: true, models: [] })).toEqual({
      ok: true,
      models: [],
    });
    expect(gatewayKeyTestSuccessSchema.safeParse({ ok: false, models: [model] }).success).toBe(
      false,
    );
  });

  it('validates plaintext API keys for length and absence of whitespace', () => {
    expect(plaintextApiKeySchema.parse('sk-ant-api03-valid_key.1234')).toBe(
      'sk-ant-api03-valid_key.1234',
    );
    expect(plaintextApiKeySchema.parse('k'.repeat(MAX_API_KEY_LENGTH))).toHaveLength(
      MAX_API_KEY_LENGTH,
    );

    expect(plaintextApiKeySchema.safeParse('').success).toBe(false);
    expect(plaintextApiKeySchema.safeParse('k'.repeat(MAX_API_KEY_LENGTH + 1)).success).toBe(false);
    expect(plaintextApiKeySchema.safeParse('sk-with space').success).toBe(false);
    expect(plaintextApiKeySchema.safeParse('sk-with\nnewline').success).toBe(false);
    expect(plaintextApiKeySchema.safeParse('sk-with\ttab').success).toBe(false);
    expect(plaintextApiKeySchema.safeParse(' sk-leading').success).toBe(false);
  });

  it('extracts the last four characters of an API key', () => {
    expect(extractApiKeyLast4('sk-proj-0123456789abcd')).toBe('abcd');
    expect(extractApiKeyLast4('1234')).toBe('1234');
    expect(extractApiKeyLast4('xy')).toBe('xy');
    expect(extractApiKeyLast4('')).toBe('');
  });

  it('validates chat context, content-free events, and feedback scores from the telemetry contract', () => {
    const common = {
      turnId: 'a'.repeat(32),
      sessionId: 'conversation-1',
      userId: 'b'.repeat(64),
    };
    expect(
      chatTelemetryContextSchema.parse({
        ...common,
        pluginVersion: '0.8.0',
        locale: 'es',
        round: 0,
      }),
    ).toMatchObject({ turnId: common.turnId, round: 0 });
    expect(
      chatTelemetryContextSchema.safeParse({
        ...common,
        pluginVersion: '0.8.0',
        locale: 'fr',
        round: -1,
      }).success,
    ).toBe(false);
    expect(
      telemetryEventsRequestSchema.parse({
        ...common,
        events: [
          {
            type: 'confirmation',
            toolCallId: 'call-1',
            actionName: 'users.delete',
            outcome: 'expired',
            decidedAt: '2026-11-30T12:00:00.000Z',
          },
          {
            type: 'turn',
            totalMs: 20,
            rounds: 1,
            toolCalls: 0,
            aborted: false,
            firstTextMs: 12,
          },
          {
            type: 'tool',
            toolCallId: 'call-2',
            actionName: 'users.update',
            startedAt: '2026-11-30T12:00:00.000Z',
            durationMs: 8,
            outcome: 'executed',
            effect: 'write',
          },
        ],
      }).events,
    ).toHaveLength(3);
    expect(
      telemetryEventsRequestSchema.safeParse({
        ...common,
        events: [
          { type: 'turn', totalMs: 0, rounds: 0, toolCalls: 0, aborted: false, firstTextMs: 1.5 },
        ],
      }).success,
    ).toBe(false);
    expect(telemetryEventsRequestSchema.safeParse({ ...common, events: [] }).success).toBe(false);
    expect(
      telemetryEventsRequestSchema.safeParse({
        ...common,
        events: Array.from({ length: 51 }, () => ({
          type: 'turn',
          totalMs: 0,
          rounds: 0,
          toolCalls: 0,
          aborted: false,
        })),
      }).success,
    ).toBe(false);
    expect(
      telemetryScoreRequestSchema.parse({
        ...common,
        name: 'user-feedback',
        value: -1,
        comment: 'Needs work',
      }).value,
    ).toBe(-1);
    expect(
      telemetryScoreRequestSchema.safeParse({
        ...common,
        name: 'user-feedback',
        value: 0,
        comment: 'x'.repeat(501),
      }).success,
    ).toBe(false);
  });
});
