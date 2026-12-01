import { getConversationPath } from '../chat/get-conversation-path';
import type { PerformanceReviewQuestion } from '../actions/read-performance';
import type { PerformanceResponse } from './types';

// Assistant message fields needed to find the question before each own turn.
export interface OwnAssistantMessage {
  conversationId: string;
  createdAt: Date;
  telemetryTurnId: string | null;
}

// Lookup required to read the user's preceding message without crossing ownership.
export interface ReviewQuestionOptions {
  findPreviousUserMessage: (
    conversationId: string,
    before: Date,
  ) => Promise<{ content: string } | null>;
  langfuseUrl?: string;
}

/**
 * Maps gateway review turns to safe rows, exposing chat text and links only
 * when an owned assistant message exists for that turn.
 */
export async function buildReviewQuestions(
  response: PerformanceResponse,
  ownAssistantMessages: OwnAssistantMessage[],
  viewerUserHash: string,
  options: ReviewQuestionOptions,
): Promise<PerformanceReviewQuestion[]> {
  const output: PerformanceReviewQuestion[] = [];
  for (const turn of response.reviewTurns) {
    const assistant =
      turn.userId === viewerUserHash
        ? ownAssistantMessages.find((message) => message.telemetryTurnId === turn.turnId)
        : undefined;
    const row: PerformanceReviewQuestion = {
      turnId: turn.turnId,
      startedAt: turn.startedAt,
      reason: turn.reason,
      ...(turn.totalMs === undefined ? {} : { totalMs: turn.totalMs }),
      ...(turn.rounds === undefined ? {} : { rounds: turn.rounds }),
    };
    if (assistant) {
      const previous = await options.findPreviousUserMessage(
        assistant.conversationId,
        assistant.createdAt,
      );
      row.question = previous?.content;
      row.conversationPath = getConversationPath(assistant.conversationId);
      const langfusePath = makeLangfusePath(options.langfuseUrl, turn.turnId);
      if (langfusePath) {
        row.langfusePath = langfusePath;
      }
      if (turn.reason === 'dislike') {
        row.comment = turn.comment;
      }
    }
    output.push(row);
  }
  return output;
}

/** Builds an optional detail URL only for an explicitly configured HTTP(S) host. */
function makeLangfusePath(rawUrl: string | undefined, turnId: string): string | undefined {
  if (!rawUrl) {
    return undefined;
  }
  try {
    const url = new URL(rawUrl);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      return undefined;
    }
    return `${url.origin}${url.pathname.replace(/\/$/, '')}/trace/${encodeURIComponent(turnId)}`;
  } catch {
    return undefined;
  }
}
