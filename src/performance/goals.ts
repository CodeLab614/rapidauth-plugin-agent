import type { GoalKey, GoalResult, GoalStatus, PerformanceTotals } from './types';

// Fixed thresholds and translation keys for each measurable performance goal.
export const GOAL_DEFINITIONS: Record<GoalKey, { target: string; direction: 'lower' | 'higher' }> =
  {
    waitTime: { target: 'performance.goals.waitTime.target', direction: 'lower' },
    totalTime: { target: 'performance.goals.totalTime.target', direction: 'lower' },
    unanswered: { target: 'performance.goals.unanswered.target', direction: 'lower' },
    failedChanges: { target: 'performance.goals.failedChanges.target', direction: 'lower' },
    dislikes: { target: 'performance.goals.dislikes.target', direction: 'lower' },
    dictation: { target: 'performance.goals.dictation.target', direction: 'lower' },
    costSavings: { target: 'performance.goals.costSavings.target', direction: 'higher' },
    costPerQuestion: { target: 'performance.goals.costPerQuestion.target', direction: 'lower' },
  };

// Translation keys displayed for the different goal states.
const STATUS_TARGETS: Record<GoalStatus, string> = {
  good: 'performance.goals.status.good',
  improve: 'performance.goals.status.improve',
  bad: 'performance.goals.status.bad',
  insufficient: 'performance.goals.status.insufficient',
  informative: 'performance.goals.status.informative',
};

// Read the aggregate value used to evaluate each goal.
const GOAL_VALUE_READERS: Record<GoalKey, (totals: PerformanceTotals) => number | null> = {
  waitTime: (totals) => totals.waitTimeP95Ms,
  totalTime: (totals) => totals.totalTimeP95Ms,
  unanswered: (totals) => (totals.turns > 0 ? totals.unansweredTurns / totals.turns : null),
  failedChanges: (totals) =>
    totals.writeAttempts > 0 ? totals.writeFailures / totals.writeAttempts : null,
  dislikes: (totals) =>
    totals.feedbackCount > 0 ? totals.dislikeCount / totals.feedbackCount : null,
  dictation: (totals) => totals.dictationPartialP95Ms,
  costSavings: (totals) =>
    totals.inputTokens > 0 && totals.cachedInputTokens !== null
      ? totals.cachedInputTokens / totals.inputTokens
      : null,
  costPerQuestion: (totals) => (totals.turns > 0 ? totals.totalCost / totals.turns : null),
};

/** Compute one goal value from the aggregate counters. */
const getGoalValue = (key: GoalKey, totals: PerformanceTotals): number | null =>
  GOAL_VALUE_READERS[key](totals);

/** Assign a status based on one goal value and its fixed thresholds. */
const getStatus = (key: GoalKey, value: number | null, totals: PerformanceTotals): GoalStatus => {
  if (key === 'costPerQuestion') {
    return 'informative';
  }
  if (totals.turns < 5 || value === null) {
    return 'insufficient';
  }
  if (key === 'dislikes' && totals.feedbackCount < 5) {
    return 'insufficient';
  }
  if (key === 'dictation' && totals.dictationSessions === 0) {
    return 'insufficient';
  }
  if (key === 'costSavings') {
    return value > 0.5 ? 'good' : 'improve';
  }
  if (key === 'waitTime' || key === 'dictation') {
    const goodLimit = key === 'waitTime' ? 2000 : 300;
    const badLimit = key === 'waitTime' ? 5000 : 800;
    if (value < goodLimit) {
      return 'good';
    }
    return value <= badLimit ? 'improve' : 'bad';
  }
  if (key === 'totalTime') {
    if (value < 10000) {
      return 'good';
    }
    return value <= 20000 ? 'improve' : 'bad';
  }

  const improveLimit = key === 'unanswered' || key === 'dislikes' ? 0.05 : 0.1;
  const goodLimit = key === 'unanswered' ? 0.02 : 0.1;
  if (key === 'failedChanges') {
    if (value < 0.02) {
      return 'good';
    }
    return value <= 0.1 ? 'improve' : 'bad';
  }
  if (key === 'dislikes') {
    if (value < 0.1) {
      return 'good';
    }
    return value <= 0.25 ? 'improve' : 'bad';
  }
  if (value < goodLimit) {
    return 'good';
  }
  return value <= improveLimit ? 'improve' : 'bad';
};

/** Evaluate every performance goal and order results from worst to best. */
export const evaluateGoals = (current: PerformanceTotals): GoalResult[] => {
  const keys = Object.keys(GOAL_DEFINITIONS) as GoalKey[];
  const priority: Record<GoalStatus, number> = {
    bad: 0,
    improve: 1,
    good: 2,
    insufficient: 3,
    informative: 4,
  };

  return keys
    .map((key) => {
      const value = getGoalValue(key, current);
      const status = getStatus(key, value, current);
      return {
        key,
        status,
        value,
        target:
          status === 'good' || status === 'improve' || status === 'bad'
            ? GOAL_DEFINITIONS[key].target
            : STATUS_TARGETS[status],
      };
    })
    .sort((left, right) => priority[left.status] - priority[right.status]);
};
