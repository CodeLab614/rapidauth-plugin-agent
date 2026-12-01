import { describe, expect, it } from 'vitest';
import type { PerformanceResponse } from './types';

describe('PerformanceResponse', () => {
  it('supports the gateway performance payload and privacy identifiers', () => {
    const response: PerformanceResponse = {
      ok: true,
      available: true,
      range: '7d',
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-08T00:00:00.000Z',
      allEnvironments: false,
      current: {
        turns: 6,
        waitTimeP95Ms: 1200,
        totalTimeP95Ms: 8000,
        unansweredTurns: 0,
        writeAttempts: 2,
        writeFailures: 0,
        feedbackCount: 5,
        dislikeCount: 1,
        dictationSessions: 1,
        dictationPartialP95Ms: 250,
        inputTokens: 1000,
        cachedInputTokens: 600,
        totalCost: 0.25,
        modelShare: 0.7,
        avgRounds: 1.5,
      },
      previous: {
        turns: 0,
        waitTimeP95Ms: 0,
        totalTimeP95Ms: 0,
        unansweredTurns: 0,
        writeAttempts: 0,
        writeFailures: 0,
        feedbackCount: 0,
        dislikeCount: 0,
        dictationSessions: 0,
        dictationPartialP95Ms: 0,
        inputTokens: 0,
        cachedInputTokens: 0,
        totalCost: 0,
        modelShare: 0,
        avgRounds: 0,
      },
      daily: [],
      failingActions: [{ actionName: 'users.update', failures: 2, attempts: 4 }],
      errorReasons: [{ errorCode: 'PROVIDER_UNAVAILABLE', count: 1 }],
      reviewTurns: [
        {
          turnId: 'turn-1',
          sessionId: 'session-1',
          userId: 'user-hash',
          startedAt: '2026-12-07T12:00:00.000Z',
          reason: 'dislike',
          comment: 'No me ayudó',
        },
      ],
      recentDislikeComments: [
        { userId: 'user-hash', comment: 'No me ayudó', at: '2026-12-07T12:00:00.000Z' },
      ],
    };

    expect(response.reviewTurns[0].userId).toBe('user-hash');
    expect(response.recentDislikeComments[0].userId).toBe('user-hash');
    expect(response.allEnvironments).toBe(false);
  });

  it('accepts unavailable percentile data across periods and daily rows', () => {
    const current: PerformanceResponse['current'] = {
      turns: 5,
      waitTimeP95Ms: null,
      totalTimeP95Ms: null,
      unansweredTurns: 0,
      writeAttempts: 0,
      writeFailures: 0,
      feedbackCount: 0,
      dislikeCount: 0,
      dictationSessions: 0,
      dictationPartialP95Ms: null,
      inputTokens: 0,
      cachedInputTokens: null,
      totalCost: 0,
      modelShare: 0,
      avgRounds: 0,
    };
    const previous: PerformanceResponse['previous'] = { ...current };
    const daily: PerformanceResponse['daily'][number] = {
      day: '2026-12-01',
      waitTimeP95Ms: null,
      totalTimeP95Ms: null,
      unansweredTurns: 0,
      turns: 5,
      totalCost: 0,
      cachedInputTokens: null,
      inputTokens: 0,
      dislikeCount: 0,
      feedbackCount: 0,
      dictationPartialP95Ms: null,
    };

    expect(current.waitTimeP95Ms).toBeNull();
    expect(current.totalTimeP95Ms).toBeNull();
    expect(current.dictationPartialP95Ms).toBeNull();
    expect(previous.waitTimeP95Ms).toBeNull();
    expect(previous.totalTimeP95Ms).toBeNull();
    expect(previous.dictationPartialP95Ms).toBeNull();
    expect(daily.waitTimeP95Ms).toBeNull();
    expect(daily.totalTimeP95Ms).toBeNull();
    expect(daily.dictationPartialP95Ms).toBeNull();
  });
});
