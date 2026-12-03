import { describe, expect, it } from 'vitest';
import { buildDiagnostics } from './diagnostics';
import { evaluateGoals } from './goals';
import type { PerformanceResponse, PerformanceTotals } from './types';

const totals = (overrides: Partial<PerformanceTotals> = {}): PerformanceTotals => ({
  turns: 10,
  waitTimeP95Ms: 1000,
  totalTimeP95Ms: 5000,
  unansweredTurns: 0,
  writeAttempts: 0,
  writeFailures: 0,
  feedbackCount: 5,
  dislikeCount: 0,
  dictationSessions: 1,
  dictationPartialP95Ms: 200,
  inputTokens: 100,
  cachedInputTokens: 60,
  totalCost: 1,
  modelShare: 0.7,
  avgRounds: 1,
  ...overrides,
});

const response = (
  current: PerformanceTotals,
  overrides: Partial<PerformanceResponse> = {},
): PerformanceResponse => ({
  ok: true,
  available: true,
  range: '7d',
  from: '2026-12-01T00:00:00.000Z',
  to: '2026-12-08T00:00:00.000Z',
  allEnvironments: false,
  current,
  previous: totals(),
  daily: [],
  failingActions: [],
  errorReasons: [],
  reviewTurns: [],
  recentDislikeComments: [],
  ...overrides,
});

describe('buildDiagnostics', () => {
  it('does not diagnose time goals when their percentiles are unavailable', () => {
    const data = response(
      totals({
        waitTimeP95Ms: null,
        totalTimeP95Ms: null,
        dictationPartialP95Ms: null,
      }),
    );
    const diagnoses = buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash');
    expect(diagnoses.map(({ id }) => id)).not.toContain('waitTime');
    expect(diagnoses.map(({ id }) => id)).not.toContain('dictation');
  });

  it('returns no diagnostics when every rule is below its activation condition', () => {
    const data = response(totals());
    expect(buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash')).toEqual([]);
  });

  it('adds the wait time diagnosis with model share values', () => {
    const data = response(totals({ waitTimeP95Ms: 2500, modelShare: 0.65 }));
    expect(buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash')[0]).toMatchObject({
      id: 'waitTime',
      severity: 'improve',
      titleKey: 'performance.diagnostics.waitTime.title',
      bodyValues: { modelShare: 0.65 },
      actions: [{ who: 'you' }, { who: 'code' }, { who: 'code' }],
    });
  });

  it('adds the cost savings diagnosis when savings are below target', () => {
    const data = response(totals({ cachedInputTokens: 20 }));
    expect(
      buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash').map(({ id }) => id),
    ).toContain('costSavings');
  });

  it('adds the multiple rounds diagnosis when average rounds exceed two', () => {
    const data = response(totals({ avgRounds: 2.01 }));
    expect(
      buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash').map(({ id }) => id),
    ).toContain('manyRounds');
  });

  it('adds a diagnosis for each failing action with at least two failures', () => {
    const data = response(totals(), {
      failingActions: [
        { actionName: 'users.update', failures: 1, attempts: 5 },
        { actionName: 'users.delete', failures: 2, attempts: 5 },
      ],
    });
    const diagnoses = buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash');
    expect(diagnoses.map(({ id }) => id)).toContain('action:users.delete');
    expect(diagnoses.map(({ id }) => id)).not.toContain('action:users.update');
  });

  it('groups unanswered counts by error reason and uses a generic reason when absent', () => {
    const data = response(totals({ unansweredTurns: 1 }), {
      errorReasons: [{ errorCode: 'PROVIDER_UNAVAILABLE', count: 1 }],
    });
    const result = buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash');
    expect(result.find(({ id }) => id === 'unanswered:PROVIDER_UNAVAILABLE')).toMatchObject({
      bodyValues: { count: 1, errorCode: 'PROVIDER_UNAVAILABLE' },
    });
    const withoutReasons = response(totals({ unansweredTurns: 1 }));
    expect(
      buildDiagnostics(withoutReasons, evaluateGoals(withoutReasons.current), 'viewer-hash').map(
        ({ id }) => id,
      ),
    ).toContain('unanswered:unknown');
  });

  it('uses localized help keys for gateway, key, interrupted, and unclassified errors', () => {
    const codes = ['PROVIDER_UNAVAILABLE', 'INVALID_KEY', 'DECRYPT_FAILED', 'not_closed', 'other'];
    const data = response(totals({ unansweredTurns: 5 }), {
      errorReasons: codes.map((errorCode) => ({ errorCode, count: 1 })),
    });
    const diagnoses = buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash');
    expect(diagnoses.map(({ bodyKey }) => bodyKey)).toEqual([
      'performance.diagnostics.unanswered.reason.providerUnavailable',
      'performance.diagnostics.unanswered.reason.invalidKey',
      'performance.diagnostics.unanswered.reason.invalidKey',
      'performance.diagnostics.unanswered.reason.interrupted',
      'performance.diagnostics.unanswered.reason.general',
    ]);
    expect(diagnoses[1].actions[0].key).toBe(
      'performance.diagnostics.unanswered.action.checkProviderKey',
    );
    expect(diagnoses[0].actions[0].key).toBe(
      'performance.diagnostics.unanswered.action.reviewGateway',
    );
  });

  it('uses the failed changes goal severity for action diagnoses', () => {
    const data = response(totals({ writeAttempts: 10, writeFailures: 2 }), {
      failingActions: [{ actionName: 'users.update', failures: 2, attempts: 5 }],
    });
    expect(buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash')[0].severity).toBe(
      'bad',
    );
  });

  it('shows only the current viewer dislike comments, capped at three', () => {
    const data = response(totals({ feedbackCount: 5, dislikeCount: 2 }), {
      recentDislikeComments: [
        { userId: 'other', comment: 'private 1', at: '2026-12-08T01:00:00.000Z' },
        { userId: 'viewer-hash', comment: 'mine 1', at: '2026-12-08T00:00:00.000Z' },
        { userId: 'viewer-hash', comment: 'mine 2', at: '2026-12-07T00:00:00.000Z' },
        { userId: 'viewer-hash', comment: 'mine 3', at: '2026-12-06T00:00:00.000Z' },
        { userId: 'viewer-hash', comment: 'mine 4', at: '2026-12-05T00:00:00.000Z' },
      ],
    });
    const diagnosis = buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash').find(
      ({ id }) => id === 'dislikes',
    );
    expect(diagnosis?.bodyValues?.comments).toEqual(['mine 1', 'mine 2', 'mine 3']);
    expect(JSON.stringify(diagnosis)).not.toContain('private 1');
  });

  it('uses a count message when the viewer has no dislike comments', () => {
    const data = response(totals({ feedbackCount: 5, dislikeCount: 3 }), {
      recentDislikeComments: [
        { userId: 'other', comment: 'private', at: '2026-12-08T01:00:00.000Z' },
      ],
    });
    const diagnosis = buildDiagnostics(data, evaluateGoals(data.current), 'viewer');
    expect(diagnosis.find(({ id }) => id === 'dislikes')).toMatchObject({
      bodyKey: 'performance.diagnostics.dislikes.bodyNoComments',
      bodyValues: { count: 3 },
    });
    expect(JSON.stringify(diagnosis)).not.toContain('private');
  });

  it('adds the dictation diagnosis when the dictation goal is not good', () => {
    const data = response(totals({ dictationPartialP95Ms: 400 }));
    expect(
      buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash').map(({ id }) => id),
    ).toContain('dictation');
  });

  it('orders bad diagnoses before improve diagnoses', () => {
    const data = response(totals({ waitTimeP95Ms: 6000, dictationPartialP95Ms: 400 }));
    const diagnoses = buildDiagnostics(data, evaluateGoals(data.current), 'viewer-hash');
    expect(diagnoses.map(({ severity }) => severity)).toEqual(['bad', 'improve']);
  });
});
