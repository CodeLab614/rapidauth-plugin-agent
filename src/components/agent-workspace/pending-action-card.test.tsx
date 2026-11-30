import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PendingActionSummary } from '../../actions/pending-actions';
import { agentMessages } from '../../messages';
import { PendingActionCard } from './pending-action-card';

vi.mock('../../actions/pending-actions', () => ({
  resolvePendingActionAction: vi.fn(),
}));

const samplePendingAction: PendingActionSummary = {
  id: 'pending-1',
  toolCallId: 'call-1',
  actionName: 'users.delete',
  input: {
    userId: 'user-42',
    revokeSessions: true,
    retryCount: 2,
    metadata: { reason: 'cleanup' },
  },
  status: 'pending',
  expiresAt: '2026-11-29T18:30:00.000Z',
};

describe('PendingActionCard', () => {
  it.each(['en', 'es'] as const)(
    'renders confirmation copy, action name, input details, and buttons in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <PendingActionCard
          locale={locale}
          pendingAction={samplePendingAction}
          onResolved={vi.fn()}
        />,
      );
      const { chat } = agentMessages[locale];

      expect(html).toContain(chat.confirmationTitle);
      expect(html).toContain(chat.confirmationDescription);
      expect(html).toContain(chat.confirmationActionLabel);
      expect(html).toContain(chat.confirmationDetailsLabel);
      expect(html).toContain(agentMessages[locale].actionLabels.usersDelete);
      expect(html).not.toContain('users.delete');
      expect(html).toContain('userId');
      expect(html).toContain('user-42');
      expect(html).toContain('true');
      expect(html).toContain('2');
      expect(html).toContain('cleanup');
      expect(html).toContain(chat.confirmButton);
      expect(html).toContain(chat.cancelActionButton);
    },
  );

  it('omits the details list when the pending action has no input fields', () => {
    const html = renderToStaticMarkup(
      <PendingActionCard
        locale="en"
        pendingAction={{
          ...samplePendingAction,
          actionName: 'sessions.revokeAll',
          input: {},
        }}
        onResolved={vi.fn()}
      />,
    );

    expect(html).toContain('revoke all');
    expect(html).not.toContain(agentMessages.en.chat.confirmationDetailsLabel);
  });

  it('renders a dash placeholder for null input values', () => {
    const html = renderToStaticMarkup(
      <PendingActionCard
        locale="en"
        pendingAction={{
          ...samplePendingAction,
          input: { note: null },
        }}
        onResolved={vi.fn()}
      />,
    );

    expect(html).toContain('note');
    expect(html).toContain('—');
  });
});
