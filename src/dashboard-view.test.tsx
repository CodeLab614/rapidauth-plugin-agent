import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import agentDashboardView from './dashboard-view';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mocks.findUnique,
    },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

it('returns true when the user dashboardView preference is agent', async () => {
  mocks.findUnique.mockResolvedValue({ dashboardView: 'agent' });

  await expect(agentDashboardView.isActive({ id: 'user-1' })).resolves.toBe(true);
  expect(mocks.findUnique).toHaveBeenCalledWith({
    where: { id: 'user-1' },
    select: { dashboardView: true },
  });
});

it('returns false when dashboardView is dashboard or the user row is missing', async () => {
  mocks.findUnique.mockResolvedValueOnce({ dashboardView: 'dashboard' });
  mocks.findUnique.mockResolvedValueOnce(null);

  await expect(agentDashboardView.isActive({ id: 'user-1' })).resolves.toBe(false);
  await expect(agentDashboardView.isActive({ id: 'user-2' })).resolves.toBe(false);
});

it('renders its children inside the placeholder shell', () => {
  const { Shell } = agentDashboardView;
  const html = renderToStaticMarkup(
    <Shell
      user={{ name: 'Ada Lovelace', email: 'ada@example.com', role: 'user' }}
      hasAdminAccess={false}
      locale="en"
    >
      <main>Agent workspace</main>
    </Shell>,
  );

  expect(html).toContain('<main>Agent workspace</main>');
});
