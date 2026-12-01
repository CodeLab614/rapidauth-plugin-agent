import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentPerformanceProps } from './components/agent-performance/agent-performance';
import type { PerformanceReadResult } from './actions/read-performance';
import PerformancePage from './performance-page';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRole: vi.fn(),
  getLocale: vi.fn(),
  read: vi.fn(),
  redirect: vi.fn(),
  capture: vi.fn<(props: AgentPerformanceProps) => void>(),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/action-catalog/get-session-action-role', () => ({
  getSessionActionRole: mocks.getRole,
}));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: mocks.getLocale }));
vi.mock('./actions/read-performance', () => ({
  readPerformanceAction: mocks.read,
}));
vi.mock('./components/agent-performance/agent-performance', () => ({
  AgentPerformance: (props: AgentPerformanceProps) => {
    mocks.capture(props);
    return <div>Performance page content</div>;
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'admin-id' } });
  mocks.getRole.mockResolvedValue('admin');
  mocks.getLocale.mockResolvedValue('es');
  mocks.read.mockResolvedValue({
    status: 'not_configured',
  } satisfies PerformanceReadResult);
  mocks.redirect.mockImplementation(() => {
    throw new Error('Redirect');
  });
});

it('loads the selected range for a full admin session', async () => {
  const html = renderToStaticMarkup(
    await PerformancePage({ searchParams: Promise.resolve({ range: '30d' }) }),
  );
  expect(html).toContain('Performance page content');
  expect(mocks.read).toHaveBeenCalledWith('30d');
  expect(mocks.capture).toHaveBeenCalledWith({
    locale: 'es',
    initialResult: { status: 'not_configured' },
  });
});

it('redirects an admin without full access, including one without the required second step', async () => {
  mocks.getRole.mockResolvedValue('user');
  await expect(PerformancePage({})).rejects.toThrow('Redirect');
  expect(mocks.redirect).toHaveBeenCalledWith('/dashboard/extensions/agent');
  expect(mocks.read).not.toHaveBeenCalled();
});

it('sends a signed-out visitor to the sign-in page', async () => {
  mocks.getSession.mockResolvedValue(null);
  await expect(PerformancePage({})).rejects.toThrow('Redirect');
  expect(mocks.redirect).toHaveBeenCalledWith('/auth/login');
  expect(mocks.getRole).not.toHaveBeenCalled();
});

it('redirects if the protected report read rejects access after the page check', async () => {
  mocks.read.mockResolvedValue({ status: 'forbidden' });
  await expect(PerformancePage({})).rejects.toThrow('Redirect');
  expect(mocks.redirect).toHaveBeenCalledWith('/dashboard/extensions/agent');
});
