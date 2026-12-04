'use client';

import type * as React from 'react';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { getFormatters } from '@/components/formatters';
import type { Locale } from '@/lib/i18n/locale';
import type { AgentPerformanceData } from '../../../actions/read-performance';
import { formatMessage } from '../../../performance/format-message';
import type { GoalKey, GoalResult } from '../../../performance/types';
import type { agentMessages } from '../../../messages';
import { BaseChart } from '@/components/charts/base-chart';
import { useChartColors } from '@/components/charts/hooks/use-chart-colors';
import { buildGaugeOption } from '@/lib/charts/gauge-options';
import { formatPerformanceDelta, formatPerformanceTarget } from '../helpers/performance-formatters';
import { formatPerformanceMessageValues } from '../helpers/performance-message-values';
import { PerformanceChart } from './performance-chart';
import { PerformanceGoalTabs } from './performance-goal-tabs';

// Labels for actions emitted by the gateway that have friendlier plugin copy.
const ACTION_LABEL_KEYS: Record<string, keyof typeof agentMessages.en.actionLabels> = {
  'users.update': 'usersEdit',
  'users.changeRole': 'usersChangeRole',
  'users.create': 'usersAdd',
  'users.delete': 'usersDelete',
  'users.setStatus': 'usersToggleStatus',
};

// Stable keys used to build translated labels for every performance goal.
const GOAL_KEYS: readonly GoalKey[] = [
  'waitTime',
  'totalTime',
  'unanswered',
  'failedChanges',
  'dislikes',
  'dictation',
  'costSavings',
  'costPerQuestion',
];

// States used by the overview meter.
type OverviewStatus = 'good' | 'improve' | 'bad' | 'empty';

// Monitor-aligned text colors for the overview state.
const STATUS_TEXT_CLASSES: Record<OverviewStatus, string> = {
  good: 'text-success',
  improve: 'text-warning',
  bad: 'text-destructive',
  empty: 'text-muted-foreground',
};

// Monitor-aligned dot colors for the overview state.
const STATUS_DOT_CLASSES: Record<OverviewStatus, string> = {
  good: 'bg-success',
  improve: 'bg-warning',
  bad: 'bg-destructive',
  empty: 'bg-muted-foreground',
};

// Gauge threshold references for each report state.
const GAUGE_STATUS_COLORS: Record<Exclude<OverviewStatus, 'empty'>, string> = {
  good: 'success',
  improve: 'warning',
  bad: 'destructive',
};

// Props of the composed performance report.
export interface PerformanceReportProps {
  data: AgentPerformanceData;
  locale: Locale;
  messages: typeof agentMessages.en;
  selected: GoalKey;
  onSelect: (key: GoalKey) => void;
  isPending: boolean;
}

/** Displays aggregate goals, daily history, diagnoses, and private chat links. */
export function PerformanceReport({
  data,
  locale,
  messages,
  selected,
  onSelect,
  isPending,
}: PerformanceReportProps): React.JSX.Element {
  const chartColors = useChartColors();
  const copy = messages.performance;
  const labels = Object.fromEntries(
    GOAL_KEYS.map((key) => [
      key,
      {
        title: copy.goal[key].title,
        description: copy.goal[key].description,
        target: formatMessage(messages, `performance.goal.target.${key}`, {
          target: formatPerformanceTarget(key, locale),
        }),
        status: copy.status,
      },
    ]),
  ) as Parameters<typeof PerformanceGoalTabs>[0]['labels'];
  const met = data.goals.filter(({ status: goalStatus }) => goalStatus === 'good').length;
  const evaluated = data.goals.filter(({ status: goalStatus }) =>
    ['good', 'improve', 'bad'].includes(goalStatus),
  ).length;
  const score = evaluated > 0 ? Math.round((met / evaluated) * 100) : 0;
  const overviewStatus = getOverviewStatus(data.goals, met, evaluated);
  const gaugeOption = chartColors
    ? buildGoalGaugeOption(met, evaluated, score, locale, overviewStatus, messages, chartColors)
    : null;

  return (
    <div className="space-y-3" aria-busy={isPending}>
      {data.response.allEnvironments ? (
        <p className="rounded-xl bg-sidebar px-4 py-3 text-sm text-muted-foreground">
          {copy.allEnvironments}
        </p>
      ) : null}
      {data.response.current.turns < 5 ? (
        <Panel className="space-y-1">
          <PanelHeading
            title={copy.empty.insufficientTitle}
            description={copy.empty.insufficientDescription}
          />
        </Panel>
      ) : null}
      <Panel className="space-y-5">
        <div className="grid gap-3 xl:grid-cols-[250px_minmax(0,1fr)]">
          <section
            aria-label={copy.overview}
            className="relative flex min-h-56 flex-col items-center justify-center rounded-2xl bg-piece p-4 text-center"
          >
            <div className="relative w-44 max-w-full">
              <BaseChart
                ariaLabel={`${copy.overview}: ${formatMessage(messages, 'performance.overviewValue', { met: getFormatters(locale).number(met, 'integer'), total: getFormatters(locale).number(evaluated, 'integer') })}`}
                height={127}
                option={gaugeOption}
              />
            </div>
            <h3 className="text-[13px] font-medium">{copy.overview}</h3>
            <span
              className={`mt-1.5 flex items-center gap-1.5 text-xs ${statusColorClass(overviewStatus)}`}
            >
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${statusDotClass(overviewStatus)}`}
              />
              {copy.overviewStatus[overviewStatus]}
            </span>
            <p className="mt-2 max-w-48 text-xs text-muted-foreground">
              {formatMessage(
                messages,
                'performance.overviewSummary',
                formatPerformanceMessageValues({ met, total: evaluated }, locale, copy),
              )}
            </p>
          </section>
          <PerformanceGoalTabs
            locale={locale}
            messages={copy}
            goals={data.goals}
            labels={labels}
            selected={selected}
            onSelect={onSelect}
            deltas={data.deltas}
            formatDelta={(value) => formatPerformanceDelta(value, locale)}
          />
        </div>
        <div className="border-t border-border" />
        <PerformanceChart
          locale={locale}
          messages={messages}
          response={data.response}
          selected={selected}
        />
      </Panel>
      <div className="grid gap-3 xl:grid-cols-[1.15fr_1fr]">
        <Panel className="space-y-3">
          <PanelHeading title={copy.diagnostics.title} description={copy.diagnostics.description} />
          {data.diagnoses.length === 0 ? (
            <p className="text-sm text-muted-foreground">{copy.diagnostics.empty}</p>
          ) : null}
          {data.diagnoses.map((diagnosis) => (
            <article className="rounded-[14px] bg-piece p-4" key={diagnosis.id}>
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-full ${diagnosis.severity === 'bad' ? 'bg-destructive' : 'bg-warning'}`}
                />
                {formatMessage(
                  messages,
                  getDiagnosisTitleKey(
                    diagnosis.titleKey,
                    typeof diagnosis.bodyValues?.count === 'number'
                      ? diagnosis.bodyValues.count
                      : undefined,
                    locale,
                  ),
                  readableValues(diagnosis.bodyValues, messages, locale),
                )}
              </h3>
              {shouldShowDiagnosisBody(diagnosis.bodyValues) ? (
                <p className="mt-2 text-sm leading-5 text-muted-foreground">
                  {formatMessage(
                    messages,
                    diagnosis.bodyKey,
                    readableValues(diagnosis.bodyValues, messages, locale),
                  )}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {diagnosis.actions.map((action) => (
                  <span
                    className="rounded-lg bg-segmented-active px-2.5 py-1.5 text-xs text-foreground"
                    key={`${diagnosis.id}-${action.key}`}
                  >
                    <strong>
                      {action.who === 'you' ? copy.diagnostics.you : copy.diagnostics.code}:
                    </strong>{' '}
                    {formatMessage(
                      messages,
                      action.key,
                      readableValues(action.values, messages, locale, action.who === 'code'),
                    )}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </Panel>
        <Panel className="space-y-3">
          <PanelHeading title={copy.reviews.title} description={copy.reviews.description} />
          {data.questions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{copy.reviews.empty}</p>
          ) : null}
          {data.questions.map((question) => {
            const isOwn = Boolean(question.conversationPath);
            const visibleComment = isOwn ? question.comment : undefined;
            const reasonKey = getReviewReasonKey(question.reason, visibleComment);
            const reasonValues = formatPerformanceMessageValues(
              {
                duration: (question.totalMs ?? 0) / 1000,
                rounds: question.rounds ?? 0,
                comment: visibleComment ?? '',
              },
              locale,
              copy,
            );
            return (
              <article
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-[14px] bg-piece p-3"
                key={question.turnId}
              >
                <p className="truncate text-sm">
                  {isOwn ? (question.question ?? copy.reviews.ownChat) : copy.reviews.otherChat}
                </p>
                <div className="row-span-2 flex flex-col items-end gap-2 text-right">
                  {question.conversationPath ? (
                    <a className="text-sm text-link" href={question.conversationPath}>
                      {copy.reviews.openChat}
                    </a>
                  ) : null}
                  {question.langfusePath ? (
                    <a
                      className="text-xs text-link"
                      href={question.langfusePath}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {copy.reviews.technicalDetails}
                    </a>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatMessage(messages, `performance.reviews.reason.${reasonKey}`, reasonValues)}
                  {' · '}
                  {getFormatters(locale).time(new Date(question.startedAt), 'dateTime')}
                </p>
              </article>
            );
          })}
        </Panel>
      </div>
    </div>
  );
}

/** Uses a generic label for dislikes without a written comment. */
function getReviewReasonKey(
  reason: AgentPerformanceData['questions'][number]['reason'],
  comment: string | undefined,
): string {
  if (reason === 'dislike' && !comment) {
    return 'dislikeGeneric';
  }
  if (reason === 'many_rounds') {
    return 'manyRounds';
  }
  return reason;
}

/** Translates known action names before inserting diagnostic values into copy. */
function readableValues(
  values: Record<string, string | number | string[]> | undefined,
  messages: typeof agentMessages.en,
  locale: Locale,
  keepTechnicalAction = false,
): Record<string, string | string[]> {
  if (!values) {
    return {};
  }
  const result = formatPerformanceMessageValues(values, locale, messages.performance);
  if (typeof values.count === 'number') {
    result.count = getFormatters(locale).number(values.count, 'integer');
  }
  if (typeof result.actionName === 'string' && !keepTechnicalAction) {
    const known = ACTION_LABEL_KEYS[result.actionName];
    if (known) {
      result.actionName = messages.actionLabels[known];
    }
  }
  return result;
}

/** Builds the Monitor gauge with a goal count in its center rather than a score. */
function buildGoalGaugeOption(
  met: number,
  evaluated: number,
  score: number,
  locale: Locale,
  status: 'good' | 'improve' | 'bad' | 'empty',
  messages: typeof agentMessages.en,
  colors: NonNullable<ReturnType<typeof useChartColors>>,
) {
  const option = buildGaugeOption(
    {
      value: score,
      thresholds: [{ max: 100, color: gaugeColor(status, colors) }],
    },
    colors,
  );
  const gauge = (
    option.series as {
      detail: { formatter?: (value: number) => string };
    }[]
  )[0];
  gauge.detail.formatter = () =>
    formatMessage(messages, 'performance.overviewValue', {
      met: getFormatters(locale).number(met, 'integer'),
      total: getFormatters(locale).number(evaluated, 'integer'),
    });
  return option;
}

/** Uses the matching Monitor status color for the evaluated goal state. */
function gaugeColor(
  status: OverviewStatus,
  colors: NonNullable<ReturnType<typeof useChartColors>>,
) {
  return status === 'empty' ? colors.mutedForeground : GAUGE_STATUS_COLORS[status];
}

/** Selects the singular or plural unanswered title and formats its number. */
function getDiagnosisTitleKey(
  titleKey: string,
  count: string | number | undefined,
  locale: Locale,
): string {
  if (titleKey === 'performance.diagnostics.unanswered.title' && typeof count === 'number') {
    return new Intl.PluralRules(locale).select(count) === 'one'
      ? 'performance.diagnostics.unanswered.titleOne'
      : titleKey;
  }
  return titleKey;
}

/** Hides a diagnosis body when its only optional content is empty. */
function shouldShowDiagnosisBody(values: Record<string, string | number | string[]> | undefined) {
  return !(typeof values?.comments === 'string' && values.comments.trim().length === 0);
}

/** Resolves the state color used by the overview card. */
function statusColorClass(status: OverviewStatus) {
  return STATUS_TEXT_CLASSES[status];
}

/** Resolves the state dot color used by the overview card. */
function statusDotClass(status: OverviewStatus) {
  return STATUS_DOT_CLASSES[status];
}

/** Chooses the overall rating from the evaluated goals. */
function getOverviewStatus(goals: GoalResult[], met: number, evaluated: number): OverviewStatus {
  if (evaluated === 0) {
    return 'empty';
  }
  if (met === evaluated) {
    return 'good';
  }
  return goals.some(({ status }) => status === 'bad') ? 'bad' : 'improve';
}
