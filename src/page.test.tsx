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
  redirect: vi.fn(),
  captureContent: vi.fn<(props: ComponentProps<typeof AgentKeysContent>) => void>(),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: mocks.getRequestLocale }));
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
  missingVariables: [],
  gatewayVersion: '1.0.0',
  keys: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
  mocks.getRequestLocale.mockResolvedValue('en');
  mocks.readAgentKeysPageState.mockResolvedValue(sampleState);
});

it.each(['en', 'es'] as const)(
  'renders the agent page header and passes loaded state to AgentKeysContent in %s',
  async (locale) => {
    mocks.getRequestLocale.mockResolvedValue(locale);
    const html = renderToStaticMarkup(await AgentPage());
    const { title, description } = agentMessages[locale].page;

    expect(html).toContain('<h1');
    expect(html).toContain(`>${title}</h1>`);
    expect(html).toContain(description);
    expect(mocks.readAgentKeysPageState).toHaveBeenCalledWith('user-1');
    expect(mocks.captureContent).toHaveBeenCalledWith({
      locale,
      initialState: sampleState,
    });
  },
);

it('redirects unauthenticated requests to /auth/login before reading provider keys', async () => {
  mocks.getSession.mockResolvedValue(null);
  mocks.redirect.mockImplementation(() => {
    throw new Error('Redirect');
  });

  await expect(AgentPage()).rejects.toThrow('Redirect');
  expect(mocks.redirect).toHaveBeenCalledWith('/auth/login');
  expect(mocks.readAgentKeysPageState).not.toHaveBeenCalled();
});
