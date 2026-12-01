import { describe, expect, it } from 'vitest';
import { computeDelta } from './deltas';
import type { GoalKey, PerformanceTotals } from './types';

const totals = (overrides: Partial<PerformanceTotals> = {}): PerformanceTotals => ({
  turns: 10,
  waitTimeP95Ms: 1000,
  totalTimeP95Ms: 5000,
  unansweredTurns: 1,
  writeAttempts: 5,
  writeFailures: 1,
  feedbackCount: 5,
  dislikeCount: 1,
  dictationSessions: 2,
  dictationPartialP95Ms: 200,
  inputTokens: 100,
  cachedInputTokens: 60,
  totalCost: 1,
  modelShare: 0.5,
  avgRounds: 1,
  ...overrides,
});

describe('computeDelta', () => {
  it('returns null when the previous period has no comparable data', () => {
    expect(computeDelta('waitTime', totals(), totals({ turns: 0 }))).toBeNull();
  });

  it.each([
    ['waitTime', 'waitTimeP95Ms'],
    ['totalTime', 'totalTimeP95Ms'],
    ['dictation', 'dictationPartialP95Ms'],
  ] as const)('returns null when either period has no %s percentile', (goal, field) => {
    expect(computeDelta(goal, totals({ [field]: null }), totals())).toBeNull();
    expect(computeDelta(goal, totals(), totals({ [field]: null }))).toBeNull();
  });

  it('calculates percentage change and marks lower wait time as better', () => {
    expect(
      computeDelta('waitTime', totals({ waitTimeP95Ms: 800 }), totals({ waitTimeP95Ms: 1000 })),
    ).toEqual({
      value: -20,
      better: true,
    });
  });

  it('marks higher unanswered rate as worse', () => {
    expect(
      computeDelta('unanswered', totals({ unansweredTurns: 2 }), totals({ unansweredTurns: 1 })),
    ).toEqual({ value: 100, better: false });
  });

  it('uses rates for failures and dislikes', () => {
    expect(
      computeDelta(
        'failedChanges',
        totals({ writeFailures: 2, writeAttempts: 10 }),
        totals({ writeFailures: 1, writeAttempts: 10 }),
      ),
    ).toEqual({ value: 100, better: false });
    expect(
      computeDelta(
        'dislikes',
        totals({ dislikeCount: 2, feedbackCount: 10 }),
        totals({ dislikeCount: 1, feedbackCount: 10 }),
      ),
    ).toEqual({ value: 100, better: false });
  });

  it('marks increasing savings as better and treats zero old values as unavailable', () => {
    const delta = computeDelta(
      'costSavings',
      totals({ cachedInputTokens: 80 }),
      totals({ cachedInputTokens: 60 }),
    );
    expect(delta?.value).toBeCloseTo(33.33333333333333);
    expect(delta?.better).toBe(true);
    expect(computeDelta('totalTime', totals(), totals({ totalTimeP95Ms: 0 }))).toBeNull();
  });

  it('returns null when either derived ratio has no denominator', () => {
    expect(computeDelta('unanswered', totals({ turns: 0 }), totals())).toBeNull();
    expect(computeDelta('costPerQuestion', totals({ turns: 0 }), totals())).toBeNull();
    expect(computeDelta('failedChanges', totals(), totals({ writeAttempts: 0 }))).toBeNull();
    expect(computeDelta('dislikes', totals(), totals({ feedbackCount: 0 }))).toBeNull();
    expect(computeDelta('costSavings', totals(), totals({ inputTokens: 0 }))).toBeNull();
    expect(computeDelta('costSavings', totals(), totals({ cachedInputTokens: null }))).toBeNull();
    expect(computeDelta('dictation', totals(), totals({ dictationSessions: 0 }))).toBeNull();
  });

  it('marks lower dictation time as better', () => {
    expect(
      computeDelta(
        'dictation',
        totals({ dictationPartialP95Ms: 100 }),
        totals({ dictationPartialP95Ms: 200 }),
      ),
    ).toEqual({ value: -50, better: true });
  });

  it('compares informative cost per question while its previous period is available', () => {
    expect(computeDelta('costPerQuestion', totals(), totals())).toEqual({
      value: 0,
      better: false,
    });
  });

  it('supports all goal keys', () => {
    const keys: GoalKey[] = [
      'waitTime',
      'totalTime',
      'unanswered',
      'failedChanges',
      'dislikes',
      'dictation',
      'costSavings',
      'costPerQuestion',
    ];
    expect(keys.map((key) => computeDelta(key, totals(), totals()))).toHaveLength(8);
  });
});
