import {
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from '@/components/dashboard/page-header';
import { getRequestLocale } from '@/lib/i18n/server';
import { agentMessages } from './messages';

/** Renders the AI Agent dashboard page in the current project language. */
export default async function AgentPage() {
  const locale = await getRequestLocale();
  const { page } = agentMessages[locale];
  return (
    <PageHeader>
      <PageHeaderTitle>{page.title}</PageHeaderTitle>
      <PageHeaderDescription>{page.description}</PageHeaderDescription>
    </PageHeader>
  );
}
