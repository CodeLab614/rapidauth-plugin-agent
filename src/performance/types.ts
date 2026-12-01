// Available performance reporting periods.
export type PerformanceRange = 'today' | '7d' | '30d' | '90d';

// Stable identifiers for the performance goals shown by the dashboard.
export type GoalKey =
  | 'waitTime'
  | 'totalTime'
  | 'unanswered'
  | 'failedChanges'
  | 'dislikes'
  | 'dictation'
  | 'costSavings'
  | 'costPerQuestion';

// States assigned to a performance goal.
export type GoalStatus = 'good' | 'improve' | 'bad' | 'insufficient' | 'informative';

// Result of evaluating one performance goal.
export interface GoalResult {
  key: GoalKey;
  status: GoalStatus;
  value: number | null;
  target: string;
}

// Change from the previous reporting period, expressed as a percentage.
export interface Delta {
  value: number;
  better: boolean;
}

// Aggregated performance counters for one reporting period.
export interface PerformanceTotals {
  turns: number;
  waitTimeP95Ms: number | null;
  totalTimeP95Ms: number | null;
  unansweredTurns: number;
  writeAttempts: number;
  writeFailures: number;
  feedbackCount: number;
  dislikeCount: number;
  dictationSessions: number;
  dictationPartialP95Ms: number | null;
  inputTokens: number;
  cachedInputTokens: number | null;
  totalCost: number;
  modelShare: number;
  avgRounds: number;
}

// Daily aggregate values used for performance charts.
export interface PerformanceDay {
  day: string;
  waitTimeP95Ms: number | null;
  totalTimeP95Ms: number | null;
  unansweredTurns: number;
  turns: number;
  totalCost: number;
  cachedInputTokens: number | null;
  inputTokens: number;
  dislikeCount: number;
  feedbackCount: number;
  dictationPartialP95Ms: number | null;
}

// An action with at least one recorded failure in the reporting period.
export interface FailingAction {
  actionName: string;
  failures: number;
  attempts: number;
}

// An aggregated reason why a turn did not receive a completed answer.
export interface PerformanceErrorReason {
  errorCode: string;
  count: number;
}

// A turn surfaced by the gateway as worth reviewing.
export interface ReviewTurn {
  turnId: string;
  sessionId: string;
  userId: string;
  startedAt: string;
  reason: 'slow' | 'error' | 'dislike' | 'many_rounds';
  totalMs?: number;
  rounds?: number;
  comment?: string;
}

// An explicitly submitted dislike comment with its privacy owner hash.
export interface RecentDislikeComment {
  userId: string;
  comment: string;
  at: string;
}

// Successful response returned by Gateway 0.6.0 performance telemetry.
export interface PerformanceResponse {
  ok: true;
  available: true;
  range: PerformanceRange;
  from: string;
  to: string;
  current: PerformanceTotals;
  previous: PerformanceTotals;
  daily: PerformanceDay[];
  failingActions: FailingAction[];
  errorReasons: PerformanceErrorReason[];
  reviewTurns: ReviewTurn[];
  recentDislikeComments: RecentDislikeComment[];
  allEnvironments: boolean;
}

// A localized action attached to a performance diagnosis.
export interface DiagnosisAction {
  who: 'you' | 'code';
  key: string;
  values?: Record<string, string | number>;
}

// A localized explanation for one active performance issue.
export interface Diagnosis {
  id: string;
  severity: 'bad' | 'improve';
  titleKey: string;
  bodyKey: string;
  bodyValues?: Record<string, string | number | string[]>;
  actions: DiagnosisAction[];
}
