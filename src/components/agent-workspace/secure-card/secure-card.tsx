'use client';

import type * as React from 'react';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { agentMessages } from '../../../messages';
import { useSecureCardStatus } from './hooks/use-secure-card-status';
import { SecureCardBody } from './subcomponents/secure-card-body';
import type { SecureCardProps } from './types';

/**
 * Renders one inline secure card in the chat: RapidAuth's own flow for turning
 * two-step verification on or off, changing the password, uploading an avatar or
 * deleting the account. Once finished or closed it stays as a small confirmation.
 */
export function SecureCard({ locale, card, user }: SecureCardProps): React.JSX.Element {
  const copy = agentMessages[locale].secureCard[card];
  const { status, complete, cancel } = useSecureCardStatus(card);

  if (status !== 'open') {
    return (
      <Panel
        aria-label={copy.title}
        aria-live="polite"
        className="flex w-full flex-col gap-1 bg-card py-3.5"
      >
        <p className="text-[13.5px] font-medium">
          {status === 'done' ? copy.done : copy.cancelled}
        </p>
      </Panel>
    );
  }

  return (
    <Panel aria-label={copy.title} className="flex w-full flex-col gap-3.5 bg-card">
      <PanelHeading title={copy.title} description={copy.description} />
      <SecureCardBody locale={locale} card={card} user={user} onDone={complete} onCancel={cancel} />
    </Panel>
  );
}
