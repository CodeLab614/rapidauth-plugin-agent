'use server';

import { createHash } from 'node:crypto';
import { getSession } from '@/lib/auth';
import { getSessionActionRole } from '@/lib/action-catalog/get-session-action-role';
import { prisma } from '@/lib/prisma';
import { readGatewayConfig } from '../gateway/config';
import { readAgentKeysPageState } from '../keys/read-provider-keys';
import { buildDiagnostics } from '../performance/diagnostics';
import { computeDelta } from '../performance/deltas';
import { evaluateGoals } from '../performance/goals';
import type {
  Delta,
  Diagnosis,
  GoalKey,
  GoalResult,
  PerformanceRange,
  PerformanceResponse,
} from '../performance/types';
import { buildReviewQuestions } from '../performance/review-questions';

// Supported dashboard periods accepted by the gateway.
const PERFORMANCE_RANGES: readonly PerformanceRange[] = ['today', '7d', '30d', '90d'];

// Safe review row sent to the browser after enforcing chat ownership.
export interface PerformanceReviewQuestion {
  turnId: string;
  startedAt: string;
  reason: PerformanceResponse['reviewTurns'][number]['reason'];
  totalMs?: number;
  rounds?: number;
  comment?: string;
  question?: string;
  conversationPath?: string;
  langfusePath?: string;
}

// Data that may safely cross to the admin's browser.
export interface AgentPerformanceData {
  response: Omit<PerformanceResponse, 'reviewTurns' | 'recentDislikeComments'>;
  goals: GoalResult[];
  diagnoses: Diagnosis[];
  questions: PerformanceReviewQuestion[];
  deltas: Partial<Record<GoalKey, Delta>>;
}

// Result of loading the report, including recoverable empty and error states.
export type PerformanceReadResult =
  | { status: 'success'; data: AgentPerformanceData }
  | {
      status: 'not_configured' | 'gateway_old' | 'error' | 'forbidden';
      gatewayVersion?: string;
    };

// Optional HTTP overrides used by the sibling test.
/**
 * Reads the admin's performance report from the gateway and attaches questions
 * only to assistant messages in conversations owned by that admin.
 */
export async function readPerformanceAction(input: unknown): Promise<PerformanceReadResult> {
  const session = await getSession();
  if (!session?.user?.id || (await getSessionActionRole(session)) !== 'admin') {
    return { status: 'forbidden' };
  }

  const range = isPerformanceRange(input) ? input : '7d';
  const keysState = await readAgentKeysPageState(session.user.id);
  if (keysState.gatewayStatus === 'not_configured') {
    return { status: 'not_configured' };
  }
  if (!keysState.gatewayFeatures.performance) {
    if (keysState.gatewayVersion) {
      return {
        status: 'gateway_old',
        gatewayVersion: keysState.gatewayVersion,
      };
    }
    return { status: 'error' };
  }

  const gateway = readGatewayConfig();
  if (!gateway.configured) {
    return { status: 'not_configured' };
  }

  let result: Response;
  try {
    result = await fetch(`${gateway.config.baseUrl}/v1/telemetry/performance?range=${range}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${gateway.config.token}`,
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return { status: 'error' };
  }
  if (!result.ok) {
    return { status: 'error' };
  }

  let payload: unknown;
  try {
    payload = await result.json();
  } catch {
    return { status: 'error' };
  }
  if (!isAvailableResponse(payload)) {
    return { status: 'not_configured' };
  }

  const userHash = createHash('sha256').update(session.user.id).digest('hex');
  const goals = evaluateGoals(payload.current);
  const diagnoses = buildDiagnostics(payload, goals, userHash);
  const ownTurns = payload.reviewTurns.filter((turn) => turn.userId === userHash);
  const assistantMessages = ownTurns.length
    ? await prisma.agentMessage.findMany({
        where: {
          role: 'assistant',
          telemetryTurnId: { in: ownTurns.map(({ turnId }) => turnId) },
          conversation: { userId: session.user.id },
        },
        select: {
          conversationId: true,
          createdAt: true,
          telemetryTurnId: true,
        },
      })
    : [];
  const questions = await buildReviewQuestions(payload, assistantMessages, userHash, {
    findPreviousUserMessage: (conversationId, before) =>
      prisma.agentMessage.findFirst({
        where: { conversationId, role: 'user', createdAt: { lt: before } },
        select: { content: true },
        orderBy: { createdAt: 'desc' },
      }),
    langfuseUrl: process.env.AGENT_LANGFUSE_UI_URL,
  });

  const deltas: Partial<Record<GoalKey, Delta>> = {};
  goals.forEach(({ key }) => {
    const delta = computeDelta(key, payload.current, payload.previous);
    if (delta) {
      deltas[key] = delta;
    }
  });
  const summary: AgentPerformanceData['response'] = {
    ok: true,
    available: true,
    range: payload.range,
    from: payload.from,
    to: payload.to,
    current: payload.current,
    previous: payload.previous,
    daily: payload.daily,
    failingActions: payload.failingActions,
    errorReasons: payload.errorReasons,
    allEnvironments: payload.allEnvironments,
  };
  return {
    status: 'success',
    data: { response: summary, goals, diagnoses, questions, deltas },
  };
}

/** Checks that a supplied range is one of the gateway's closed range values. */
function isPerformanceRange(input: unknown): input is PerformanceRange {
  return typeof input === 'string' && PERFORMANCE_RANGES.includes(input as PerformanceRange);
}

/** Narrows a parsed gateway response to an available performance report. */
function isAvailableResponse(input: unknown): input is PerformanceResponse {
  return (
    typeof input === 'object' &&
    input !== null &&
    'ok' in input &&
    input.ok === true &&
    'available' in input &&
    input.available === true
  );
}
