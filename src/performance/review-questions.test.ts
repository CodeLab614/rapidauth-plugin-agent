import { expect, it, vi } from 'vitest';
import { PERFORMANCE_RESPONSE_FIXTURE } from '../testing/performance-response';
import { buildReviewQuestions } from './review-questions';

it('shows questions, comments, and links only for the current admin’s own chats', async () => {
  const findPreviousUserMessage = vi.fn().mockResolvedValue({ content: 'My own question' });
  const questions = await buildReviewQuestions(
    PERFORMANCE_RESPONSE_FIXTURE,
    [
      {
        conversationId: 'conversation-own',
        createdAt: new Date('2026-11-29T14:56:00.000Z'),
        telemetryTurnId: 'turn-own',
      },
      {
        conversationId: 'conversation-unrelated',
        createdAt: new Date('2026-11-29T14:58:00.000Z'),
        telemetryTurnId: 'turn-other',
      },
    ],
    'viewer-hash',
    { findPreviousUserMessage, langfuseUrl: 'https://langfuse.example/app' },
  );

  expect(questions[0]).toMatchObject({
    question: 'My own question',
    conversationPath: '/dashboard/extensions/agent/chat/conversation-own',
    langfusePath: 'https://langfuse.example/app/trace/turn-own',
  });
  expect(questions[1]).not.toHaveProperty('question');
  expect(questions[1]).not.toHaveProperty('comment');
  expect(questions[1]).not.toHaveProperty('conversationPath');
  expect(questions[2]).not.toHaveProperty('question');
  expect(questions[2]).not.toHaveProperty('conversationPath');
  expect(findPreviousUserMessage).toHaveBeenCalledTimes(1);
});

it('omits optional Langfuse links when unset or invalid', async () => {
  const ownMessage = [
    {
      conversationId: 'conversation-own',
      createdAt: new Date('2026-11-29T14:56:00.000Z'),
      telemetryTurnId: 'turn-own',
    },
  ];
  const options = { findPreviousUserMessage: vi.fn().mockResolvedValue(null) };
  const withoutUrl = await buildReviewQuestions(
    PERFORMANCE_RESPONSE_FIXTURE,
    ownMessage,
    'viewer-hash',
    options,
  );
  expect(withoutUrl[0]).not.toHaveProperty('langfusePath');

  const unsafeUrl = await buildReviewQuestions(
    PERFORMANCE_RESPONSE_FIXTURE,
    ownMessage,
    'viewer-hash',
    {
      ...options,
      langfuseUrl: 'https://user:password@example.com',
    },
  );
  expect(unsafeUrl[0]).not.toHaveProperty('langfusePath');

  const malformedUrl = await buildReviewQuestions(
    PERFORMANCE_RESPONSE_FIXTURE,
    ownMessage,
    'viewer-hash',
    { ...options, langfuseUrl: 'https://[' },
  );
  expect(malformedUrl[0]).not.toHaveProperty('langfusePath');
});

it('keeps an explicit dislike comment for a matching owned turn', async () => {
  const response = {
    ...PERFORMANCE_RESPONSE_FIXTURE,
    reviewTurns: PERFORMANCE_RESPONSE_FIXTURE.reviewTurns.map((turn) =>
      turn.turnId === 'turn-own'
        ? { ...turn, reason: 'dislike' as const, comment: 'My own comment' }
        : turn,
    ),
  };
  const rows = await buildReviewQuestions(
    response,
    [
      {
        conversationId: 'conversation-own',
        createdAt: new Date('2026-11-29T14:56:00.000Z'),
        telemetryTurnId: 'turn-own',
      },
    ],
    'viewer-hash',
    { findPreviousUserMessage: vi.fn().mockResolvedValue(null) },
  );
  expect(rows[0]).toMatchObject({ reason: 'dislike', comment: 'My own comment' });
  expect(rows[0].question).toBeUndefined();
});
