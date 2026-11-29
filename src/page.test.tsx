import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getRequestLocale } from '@/lib/i18n/server';
import StarterPage from './page';

vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: vi.fn() }));

it.each([
  ['en', 'Starter plugin'],
  ['es', 'Plugin de ejemplo'],
] as const)('renders the starter title in %s', async (locale, title) => {
  vi.mocked(getRequestLocale).mockResolvedValue(locale);
  const html = renderToStaticMarkup(await StarterPage());
  expect(html).toContain('<h1');
  expect(html).toContain(`>${title}</h1>`);
});
