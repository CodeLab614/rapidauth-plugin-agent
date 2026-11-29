import { PageHeader, PageHeaderTitle } from '@/components/dashboard/page-header';
import { getRequestLocale } from '@/lib/i18n/server';
import en from '../messages/en.json';
import es from '../messages/es.json';

// Built-in catalogs for this example plugin.
const messages = { en, es };

/** Renders the starter's one dashboard page in the current project language. */
export default async function StarterPage() {
  const locale = await getRequestLocale();
  return (
    <PageHeader>
      <PageHeaderTitle>{messages[locale].page.title}</PageHeaderTitle>
    </PageHeader>
  );
}
