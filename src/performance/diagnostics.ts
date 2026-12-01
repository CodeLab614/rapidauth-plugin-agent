import type { Diagnosis, GoalResult, GoalStatus, PerformanceResponse } from './types';

/** Build a lookup from goal key to the result used by each diagnostic rule. */
const indexGoals = (goals: GoalResult[]): Map<GoalResult['key'], GoalResult> =>
  new Map(goals.map((goal) => [goal.key, goal]));

/** Resolve diagnostic severity from the goal state that triggered it. */
const severityFor = (status: GoalStatus | undefined): 'bad' | 'improve' =>
  status === 'bad' ? 'bad' : 'improve';

/** Create a diagnosis from an active goal state. */
const goalDiagnosis = (
  id: string,
  key: GoalResult['key'],
  goals: Map<GoalResult['key'], GoalResult>,
  titleKey: string,
  bodyKey: string,
  actions: Diagnosis['actions'],
  bodyValues?: Diagnosis['bodyValues'],
): Diagnosis | null => {
  const goal = goals.get(key);
  if (
    !goal ||
    goal.status === 'good' ||
    goal.status === 'insufficient' ||
    goal.status === 'informative'
  ) {
    return null;
  }
  return {
    id,
    severity: severityFor(goal.status),
    titleKey,
    bodyKey,
    actions,
    ...(bodyValues ? { bodyValues } : {}),
  };
};

/** Build localized diagnoses for active performance goals and observed failures. */
export const buildDiagnostics = (
  data: PerformanceResponse,
  goals: GoalResult[],
  viewerUserHash: string,
): Diagnosis[] => {
  const indexedGoals = indexGoals(goals);
  const diagnoses: Diagnosis[] = [];
  const waitTime = goalDiagnosis(
    'waitTime',
    'waitTime',
    indexedGoals,
    'performance.diagnostics.waitTime.title',
    'performance.diagnostics.waitTime.body',
    [
      { who: 'you', key: 'performance.diagnostics.waitTime.action.chooseModel' },
      { who: 'code', key: 'performance.diagnostics.waitTime.action.rememberInstructions' },
      { who: 'code', key: 'performance.diagnostics.waitTime.action.sendRelevantInstructions' },
    ],
    { modelShare: data.current.modelShare },
  );
  if (waitTime) {
    diagnoses.push(waitTime);
  }

  const costSavings = goalDiagnosis(
    'costSavings',
    'costSavings',
    indexedGoals,
    'performance.diagnostics.costSavings.title',
    'performance.diagnostics.costSavings.body',
    [{ who: 'code', key: 'performance.diagnostics.costSavings.action.rememberInstructions' }],
  );
  if (costSavings) {
    diagnoses.push(costSavings);
  }

  if (data.current.avgRounds > 2) {
    diagnoses.push({
      id: 'manyRounds',
      severity: 'improve',
      titleKey: 'performance.diagnostics.manyRounds.title',
      bodyKey: 'performance.diagnostics.manyRounds.body',
      bodyValues: { avgRounds: data.current.avgRounds },
      actions: [
        { who: 'code', key: 'performance.diagnostics.manyRounds.action.adjustInstructions' },
      ],
    });
  }

  const failedChanges = indexedGoals.get('failedChanges');
  data.failingActions
    .filter((action) => action.failures >= 2)
    .forEach((action) => {
      diagnoses.push({
        id: `action:${action.actionName}`,
        severity: severityFor(failedChanges?.status),
        titleKey: 'performance.diagnostics.action.title',
        bodyKey: 'performance.diagnostics.action.body',
        bodyValues: { actionName: action.actionName, failures: action.failures },
        actions: [
          {
            who: 'you',
            key: 'performance.diagnostics.action.action.checkDashboard',
            values: { actionName: action.actionName },
          },
          {
            who: 'code',
            key: 'performance.diagnostics.action.action.reviewAction',
            values: { actionName: action.actionName },
          },
        ],
      });
    });

  const unanswered = indexedGoals.get('unanswered');
  if (unanswered && unanswered.status !== 'good' && unanswered.status !== 'insufficient') {
    const reasons =
      data.errorReasons.length > 0
        ? data.errorReasons
        : [{ errorCode: 'unknown', count: data.current.unansweredTurns }];
    reasons.forEach(({ errorCode, count }) => {
      let reasonKey = 'general';
      if (errorCode === 'PROVIDER_UNAVAILABLE') {
        reasonKey = 'providerUnavailable';
      } else if (errorCode === 'INVALID_KEY' || errorCode === 'DECRYPT_FAILED') {
        reasonKey = 'invalidKey';
      } else if (errorCode === 'not_closed' || errorCode === 'aborted') {
        reasonKey = 'interrupted';
      }
      const actions =
        errorCode === 'INVALID_KEY' || errorCode === 'DECRYPT_FAILED'
          ? [
              {
                who: 'you' as const,
                key: 'performance.diagnostics.unanswered.action.checkProviderKey',
              },
            ]
          : [
              {
                who: 'you' as const,
                key: 'performance.diagnostics.unanswered.action.reviewGateway',
              },
            ];
      diagnoses.push({
        id: `unanswered:${errorCode}`,
        severity: severityFor(unanswered.status),
        titleKey: 'performance.diagnostics.unanswered.title',
        bodyKey: `performance.diagnostics.unanswered.reason.${reasonKey}`,
        bodyValues: { count, errorCode },
        actions,
      });
    });
  }

  const viewerComments = data.recentDislikeComments
    .filter(({ userId }) => userId === viewerUserHash)
    .slice(0, 3)
    .map(({ comment }) => comment);
  const dislikes = goalDiagnosis(
    'dislikes',
    'dislikes',
    indexedGoals,
    'performance.diagnostics.dislikes.title',
    viewerComments.length > 0
      ? 'performance.diagnostics.dislikes.body'
      : 'performance.diagnostics.dislikes.bodyNoComments',
    [{ who: 'you', key: 'performance.diagnostics.dislikes.action.reviewChats' }],
    viewerComments.length > 0 ? { comments: viewerComments } : { count: data.current.dislikeCount },
  );
  if (dislikes) {
    diagnoses.push(dislikes);
  }

  const dictation = goalDiagnosis(
    'dictation',
    'dictation',
    indexedGoals,
    'performance.diagnostics.dictation.title',
    'performance.diagnostics.dictation.body',
    [{ who: 'code', key: 'performance.diagnostics.dictation.action.reviewGatewayCapacity' }],
  );
  if (dictation) {
    diagnoses.push(dictation);
  }

  const severityOrder = { bad: 0, improve: 1 };
  return diagnoses.sort(
    (left, right) => severityOrder[left.severity] - severityOrder[right.severity],
  );
};
