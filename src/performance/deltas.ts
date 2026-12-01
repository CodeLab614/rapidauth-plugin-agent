import { GOAL_DEFINITIONS } from './goals';
import type { Delta, GoalKey, PerformanceTotals } from './types';

// Read the comparable numeric value for each goal from a period's totals.
const GOAL_VALUE_READERS: Record<GoalKey, (totals: PerformanceTotals) => number | null> = {
  waitTime: (totals) => totals.waitTimeP95Ms,
  totalTime: (totals) => totals.totalTimeP95Ms,
  unanswered: (totals) => (totals.turns > 0 ? totals.unansweredTurns / totals.turns : null),
  failedChanges: (totals) =>
    totals.writeAttempts > 0 ? totals.writeFailures / totals.writeAttempts : null,
  dislikes: (totals) =>
    totals.feedbackCount > 0 ? totals.dislikeCount / totals.feedbackCount : null,
  dictation: (totals) => (totals.dictationSessions > 0 ? totals.dictationPartialP95Ms : null),
  costSavings: (totals) =>
    totals.inputTokens > 0 && totals.cachedInputTokens !== null
      ? totals.cachedInputTokens / totals.inputTokens
      : null,
  costPerQuestion: (totals) => (totals.turns > 0 ? totals.totalCost / totals.turns : null),
};

/** Get the numeric value used to compare one goal across periods. */
const getComparableValue = (key: GoalKey, totals: PerformanceTotals): number | null =>
  GOAL_VALUE_READERS[key](totals);

/** Calculate the percentage change and whether the change moves toward the goal. */
export const computeDelta = (
  goal: GoalKey,
  current: PerformanceTotals,
  previous: PerformanceTotals,
): Delta | null => {
  if (previous.turns <= 0) {
    return null;
  }
  const currentValue = getComparableValue(goal, current);
  const previousValue = getComparableValue(goal, previous);
  if (currentValue === null || previousValue === null || previousValue === 0) {
    return null;
  }

  const value = ((currentValue - previousValue) / Math.abs(previousValue)) * 100;
  const higherIsBetter = GOAL_DEFINITIONS[goal].direction === 'higher';
  return { value, better: higherIsBetter ? value > 0 : value < 0 };
};
