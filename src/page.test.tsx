import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentKeysContent } from './components/agent-keys-content';
import type { AgentKeysPageState } from './keys/read-provider-keys';
import { agentMessages } from './messages';
import AgentPage from './page';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestLocale: vi.fn(),
  readAgentKeysPageState: vi.fn(),
  findUniqueUser: vi.fn(),
  redirect: vi.fn(),
  captureContent: vi.fn<(props: ComponentProps<typeof AgentKeysContent>) => void>(),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/i18n/server', () => ({
  getRequestLocale: mocks.getRequestLocale,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mocks.findUniqueUser,
    },
  },
}));
vi.mock('./keys/read-provider-keys', () => ({
  readAgentKeysPageState: mocks.readAgentKeysPageState,
}));
vi.mock('./components/agent-keys-content', () => ({
  AgentKeysContent: (props: ComponentProps<typeof AgentKeysContent>) => {
    mocks.captureContent(props);
    return <div data-testid="agent-keys-content" />;
  },
}));

const sampleState: AgentKeysPageState = {
  gatewayStatus: 'ready',
  feedbackEnabled: true,
  gatewayFeatures: { feedback: true, performance: true, promptCache: true },
  missingVariables: [],
  gatewayVersion: '1.0.0',
  keys: [
    {
      id: 'key-1',
      provider: 'anthropic',
      last4: '4321',
      defaultModel: 'claude-sonnet-4-5',
      defaultModelName: 'Claude Sonnet 4.5',
      keyMismatch: false,
      updatedAt: '2026-11-29T04:00:00.000Z',
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
  mocks.getRequestLocale.mockResolvedValue('en');
  mocks.readAgentKeysPageState.mockResolvedValue(sampleState);
  mocks.findUniqueUser.mockResolvedValue({ dashboardView: 'dashboard' });
});

it.each(['en', 'es'] as const)(
  'renders the agent page header and passes loaded state and dashboardView to AgentKeysContent in %s',
  async (locale) => {
    mocks.getRequestLocale.mockResolvedValue(locale);
    mocks.findUniqueUser.mockResolvedValue({ dashboardView: 'agent' });
    const html = renderToStaticMarkup(await AgentPage());
    const { title, description } = agentMessages[locale].page;

    expect(html).toContain('<h1');
    expect(html).toContain(`>${title}</h1>`);
    expect(html).toContain(description);
    expect(mocks.readAgentKeysPageState).toHaveBeenCalledWith('user-1');
    expect(mocks.findUniqueUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { dashboardView: true },
    });
    expect(mocks.captureContent).toHaveBeenCalledWith({
      locale,
      initialState: sampleState,
      dashboardView: 'agent',
    });
  },
);

it('defaults dashboardView to dashboard when user preference is not agent or no provider keys are saved', async () => {
  mocks.findUniqueUser.mockResolvedValueOnce(null);
  renderToStaticMarkup(await AgentPage());

  expect(mocks.captureContent).toHaveBeenCalledWith({
    locale: 'en',
    initialState: sampleState,
    dashboardView: 'dashboard',
  });

  const emptyKeysState: AgentKeysPageState = { ...sampleState, keys: [] };
  mocks.readAgentKeysPageState.mockResolvedValueOnce(emptyKeysState);
  mocks.findUniqueUser.mockResolvedValueOnce({ dashboardView: 'agent' });
  renderToStaticMarkup(await AgentPage());

  expect(mocks.captureContent).toHaveBeenLastCalledWith({
    locale: 'en',
    initialState: emptyKeysState,
    dashboardView: 'dashboard',
  });
});

it('redirects unauthenticated requests to /auth/login before reading provider keys', async () => {
  mocks.getSession.mockResolvedValue(null);
  mocks.redirect.mockImplementation(() => {
    throw new Error('Redirect');
  });

  await expect(AgentPage()).rejects.toThrow('Redirect');
  expect(mocks.redirect).toHaveBeenCalledWith('/auth/login');
  expect(mocks.readAgentKeysPageState).not.toHaveBeenCalled();
  expect(mocks.findUniqueUser).not.toHaveBeenCalled();
});

it('omits the gateway badge when the gateway is unavailable', async () => {
  const unavailableState: AgentKeysPageState = { ...sampleState, gatewayStatus: 'unreachable' };
  mocks.readAgentKeysPageState.mockResolvedValueOnce(unavailableState);

  const html = renderToStaticMarkup(await AgentPage());

  expect(html).not.toContain(agentMessages.en.gateway.ready.title);
});

it('shows only the ready title when the gateway version is empty', async () => {
  const unversionedState: AgentKeysPageState = { ...sampleState, gatewayVersion: '' };
  mocks.readAgentKeysPageState.mockResolvedValueOnce(unversionedState);

  const html = renderToStaticMarkup(await AgentPage());

  expect(html).toContain(agentMessages.en.gateway.ready.title);
  expect(html).not.toContain(' · ');
});
