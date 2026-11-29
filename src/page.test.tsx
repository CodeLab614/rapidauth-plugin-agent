import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getRequestLocale } from '@/lib/i18n/server';
import { agentMessages } from './messages';
import AgentPage from './page';

vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: vi.fn() }));

it.each(['en', 'es'] as const)('renders the agent page header in %s', async (locale) => {
  vi.mocked(getRequestLocale).mockResolvedValue(locale);
  const html = renderToStaticMarkup(await AgentPage());
  const { title, description } = agentMessages[locale].page;

  expect(html).toContain('<h1');
  expect(html).toContain(`>${title}</h1>`);
  expect(html).toContain(description);
});
