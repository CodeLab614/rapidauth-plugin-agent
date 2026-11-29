import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../messages';
import { DashboardViewTogglePanel } from './dashboard-view-toggle-panel';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  setDashboardViewAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock('../actions/conversations', () => ({
  setDashboardViewAction: mocks.setDashboardViewAction,
}));

describe('DashboardViewTogglePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['en', 'es'] as const)(
    'renders the classic dashboard badge and switch-to-agent button when currentView is dashboard in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <DashboardViewTogglePanel locale={locale} currentView="dashboard" />,
      );
      const { viewToggle } = agentMessages[locale];

      expect(html).toContain(viewToggle.title);
      expect(html).toContain(viewToggle.description);
      expect(html).toContain(viewToggle.activeDashboard);
      expect(html).toContain(viewToggle.switchToAgent);
    },
  );

  it.each(['en', 'es'] as const)(
    'renders the agent view badge and switch-to-dashboard button when currentView is agent in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <DashboardViewTogglePanel locale={locale} currentView="agent" />,
      );
      const { viewToggle } = agentMessages[locale];

      expect(html).toContain(viewToggle.activeAgent);
      expect(html).toContain(viewToggle.switchToDashboard);
    },
  );
});
