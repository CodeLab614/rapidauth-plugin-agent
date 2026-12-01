import { describe, expect, it } from 'vitest';
import { evaluateGoals } from './goals';
import type { PerformanceTotals } from './types';

const totals = (overrides: Partial<PerformanceTotals> = {}): PerformanceTotals => ({
  turns: 10,
  waitTimeP95Ms: 1999,
  totalTimeP95Ms: 9999,
  unansweredTurns: 0,
  writeAttempts: 10,
  writeFailures: 0,
  feedbackCount: 5,
  dislikeCount: 0,
  dictationSessions: 1,
  dictationPartialP95Ms: 299,
  inputTokens: 100,
  cachedInputTokens: 51,
  totalCost: 1,
  modelShare: 0.7,
  avgRounds: 1,
  ...overrides,
});

const statuses = (result: ReturnType<typeof evaluateGoals>) =>
  Object.fromEntries(result.map(({ key, status }) => [key, status]));

describe('evaluateGoals', () => {
  it('classifies values below each lower threshold as good', () => {
    expect(statuses(evaluateGoals(totals()))).toEqual({
      waitTime: 'good',
      totalTime: 'good',
      unanswered: 'good',
      failedChanges: 'good',
      dislikes: 'good',
      dictation: 'good',
      costSavings: 'good',
      costPerQuestion: 'informative',
    });
  });

  it('classifies each lower boundary as improve', () => {
    expect(
      statuses(
        evaluateGoals(
          totals({
            turns: 50,
            waitTimeP95Ms: 2000,
            totalTimeP95Ms: 10000,
            unansweredTurns: 1,
            writeAttempts: 50,
            writeFailures: 1,
            feedbackCount: 50,
            dislikeCount: 5,
            dictationPartialP95Ms: 300,
            cachedInputTokens: 50,
          }),
        ),
      ),
    ).toMatchObject({
      waitTime: 'improve',
      totalTime: 'improve',
      unanswered: 'improve',
      failedChanges: 'improve',
      dislikes: 'improve',
      dictation: 'improve',
      costSavings: 'improve',
    });
  });

  it('keeps upper boundaries in the improve band and values above them bad', () => {
    const atUpper = statuses(
      evaluateGoals(
        totals({
          waitTimeP95Ms: 5000,
          totalTimeP95Ms: 20000,
          turns: 100,
          unansweredTurns: 5,
          writeFailures: 1,
          writeAttempts: 10,
          feedbackCount: 8,
          dislikeCount: 2,
          dictationPartialP95Ms: 800,
        }),
      ),
    );
    expect(atUpper).toMatchObject({
      waitTime: 'improve',
      totalTime: 'improve',
      unanswered: 'improve',
      failedChanges: 'improve',
      dislikes: 'improve',
      dictation: 'improve',
    });
    expect(
      statuses(
        evaluateGoals(
          totals({
            waitTimeP95Ms: 5001,
            totalTimeP95Ms: 20001,
            unansweredTurns: 6,
            writeFailures: 2,
            dislikeCount: 2,
            feedbackCount: 5,
            dictationPartialP95Ms: 801,
          }),
        ),
      ),
    ).toMatchObject({
      waitTime: 'bad',
      totalTime: 'bad',
      unanswered: 'bad',
      failedChanges: 'bad',
      dislikes: 'bad',
      dictation: 'bad',
    });
  });

  it('requires at least five turns for every evaluable goal', () => {
    const result = evaluateGoals(totals({ turns: 4 }));
    expect(
      result
        .filter(({ key }) => key !== 'costPerQuestion')
        .every(({ status }) => status === 'insufficient'),
    ).toBe(true);
    expect(result.find(({ key }) => key === 'costPerQuestion')?.status).toBe('informative');
  });

  it('marks missing time percentiles insufficient instead of treating them as zero', () => {
    const result = evaluateGoals(
      totals({
        waitTimeP95Ms: null,
        totalTimeP95Ms: null,
        dictationPartialP95Ms: null,
      }),
    );
    expect(statuses(result)).toMatchObject({
      waitTime: 'insufficient',
      totalTime: 'insufficient',
      dictation: 'insufficient',
    });
    expect(
      result.filter(({ key }) => ['waitTime', 'totalTime', 'dictation'].includes(key)),
    ).toMatchObject([{ value: null }, { value: null }, { value: null }]);
  });

  it('marks feedback and dictation as insufficient without enough observations', () => {
    expect(
      statuses(evaluateGoals(totals({ feedbackCount: 4, dictationSessions: 0 }))),
    ).toMatchObject({
      dislikes: 'insufficient',
      dictation: 'insufficient',
    });
    expect(statuses(evaluateGoals(totals({ feedbackCount: 0, dislikeCount: 0 })))).toMatchObject({
      dislikes: 'insufficient',
    });
  });

  it('marks write changes insufficient when none were attempted', () => {
    expect(
      statuses(evaluateGoals(totals({ writeAttempts: 0, writeFailures: 0 }))).failedChanges,
    ).toBe('insufficient');
  });

  it('marks cost savings insufficient when input cache data is unavailable', () => {
    expect(
      statuses(evaluateGoals(totals({ inputTokens: 0, cachedInputTokens: 0 }))).costSavings,
    ).toBe('insufficient');
    expect(
      statuses(evaluateGoals(totals({ inputTokens: 1, cachedInputTokens: null }))).costSavings,
    ).toBe('insufficient');
  });

  it('never marks cost savings bad and reports the average cost informatively', () => {
    const result = evaluateGoals(totals({ cachedInputTokens: 0, totalCost: 2, turns: 10 }));
    expect(result.find(({ key }) => key === 'costSavings')?.status).toBe('improve');
    expect(result.find(({ key }) => key === 'costSavings')?.status).not.toBe('bad');
    expect(result.find(({ key }) => key === 'costPerQuestion')?.value).toBe(0.2);
  });

  it('avoids dividing by zero and orders results from worst to informative', () => {
    const result = evaluateGoals(totals({ turns: 0, totalCost: 10 }));
    expect(result.find(({ key }) => key === 'costPerQuestion')?.value).toBeNull();
    expect(result.map(({ status }) => status)).toEqual([
      'insufficient',
      'insufficient',
      'insufficient',
      'insufficient',
      'insufficient',
      'insufficient',
      'insufficient',
      'informative',
    ]);
  });
});
