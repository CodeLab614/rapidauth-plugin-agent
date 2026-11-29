import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip';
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
    'renders the classic dashboard badge and Segmented options when a provider is connected in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <TooltipProvider>
          <DashboardViewTogglePanel locale={locale} currentView="dashboard" hasProviderKeys />
        </TooltipProvider>,
      );
      const { viewToggle } = agentMessages[locale];

      expect(html).toContain(viewToggle.title);
      expect(html).toContain(viewToggle.description);
      expect(html).toContain(viewToggle.activeDashboard);
      expect(html).toContain(viewToggle.classicOption);
      expect(html).toContain(viewToggle.agentOption);
      expect(html).not.toContain(viewToggle.requiresProviderTitle);
    },
  );

  it.each(['en', 'es'] as const)(
    'renders the agent view badge when currentView is agent and providers are connected in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <TooltipProvider>
          <DashboardViewTogglePanel locale={locale} currentView="agent" hasProviderKeys />
        </TooltipProvider>,
      );
      const { viewToggle } = agentMessages[locale];

      expect(html).toContain(viewToggle.activeAgent);
      expect(html).toContain(viewToggle.classicOption);
      expect(html).toContain(viewToggle.agentOption);
    },
  );

  it.each(['en', 'es'] as const)(
    'disables switching and shows a provider-required notice when no provider keys exist in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <TooltipProvider>
          <DashboardViewTogglePanel locale={locale} currentView="agent" hasProviderKeys={false} />
        </TooltipProvider>,
      );
      const { viewToggle } = agentMessages[locale];

      expect(html).toContain(viewToggle.activeDashboard);
      expect(html).toContain(viewToggle.requiresProviderTitle);
      expect(html).toContain(viewToggle.requiresProviderDescription);
    },
  );
});
