'use client';

import type * as React from 'react';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
} from '@/components/dashboard/page-header';
import { Segmented, SegmentedItem } from '@/components/segmented';
import type { Locale } from '@/lib/i18n/locale';
import { readPerformanceAction } from '../../actions/read-performance';
import type { PerformanceReadResult } from '../../actions/read-performance';
import type { GoalKey, PerformanceRange } from '../../performance/types';
import { agentMessages } from '../../messages';
import { PerformanceReport } from './subcomponents/performance-report';
import { PerformanceState } from './subcomponents/performance-state';

// Supported display periods in selector order.
const RANGES: readonly PerformanceRange[] = ['today', '7d', '30d', '90d'];

// Human-readable periods keyed separately from the gateway values.
const RANGE_LABELS: Record<PerformanceRange, keyof typeof agentMessages.en.performance.range> = {
  today: 'todayShort',
  '7d': 'sevenDaysShort',
  '30d': 'thirtyDaysShort',
  '90d': 'ninetyDaysShort',
};

// Props of the admin performance dashboard.
export interface AgentPerformanceProps {
  locale: Locale;
  initialResult: PerformanceReadResult;
}

/** Renders the admin performance report and its recoverable states. */
export function AgentPerformance({
  locale,
  initialResult,
}: AgentPerformanceProps): React.JSX.Element {
  const messages = agentMessages[locale];
  const copy = messages.performance;
  const router = useRouter();
  const [result, setResult] = useState(initialResult);
  const [range, setRange] = useState<PerformanceRange>(
    initialResult.status === 'success' ? initialResult.data.response.range : '7d',
  );
  const [selected, setSelected] = useState<GoalKey>(
    initialResult.status === 'success'
      ? (initialResult.data.goals[0]?.key ?? 'waitTime')
      : 'waitTime',
  );
  const [isPending, startTransition] = useTransition();

  const load = (nextRange: PerformanceRange) => {
    setRange(nextRange);
    router.replace(`/dashboard/extensions/agent/performance?range=${nextRange}`, { scroll: false });
    startTransition(async () => setResult(await readPerformanceAction(nextRange)));
  };

  return (
    <div className="space-y-3 p-3 md:p-4" data-performance-dashboard>
      <PageHeader>
        <PageHeaderTitle>{copy.title}</PageHeaderTitle>
        <PageHeaderDescription>{copy.description}</PageHeaderDescription>
        <PageHeaderActions>
          <Segmented
            aria-label={copy.range.label}
            className="w-auto max-w-full"
            display="full"
            onValueChange={(value) => {
              if (RANGES.includes(value as PerformanceRange)) {
                load(value as PerformanceRange);
              }
            }}
            value={range}
          >
            {RANGES.map((item) => (
              <SegmentedItem className="h-8 flex-none px-3.5" key={item} value={item}>
                {copy.range[RANGE_LABELS[item]]}
              </SegmentedItem>
            ))}
          </Segmented>
        </PageHeaderActions>
      </PageHeader>
      {result.status === 'success' ? (
        <PerformanceReport
          data={result.data}
          locale={locale}
          messages={messages}
          selected={selected}
          onSelect={setSelected}
          isPending={isPending}
        />
      ) : (
        <PerformanceState
          status={result.status}
          gatewayVersion={result.gatewayVersion}
          onRetry={() => load(range)}
          isPending={isPending}
          locale={locale}
        />
      )}
    </div>
  );
}
