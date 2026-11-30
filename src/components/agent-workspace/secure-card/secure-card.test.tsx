import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { agentMessages } from '../../../messages';
import { findAll, mountComponent } from '../../../testing/react-hook-runtime';
import { SecureCard } from './secure-card';
import { SecureCardBody } from './subcomponents/secure-card-body';
import type { SecureCardProps } from './types';

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock('react', async () => (await import('../../../testing/react-hook-runtime')).reactMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/components/panel', () => ({ Panel: () => null }));
vi.mock('@/components/panel-heading', () => ({ PanelHeading: () => null }));
vi.mock('./subcomponents/secure-card-body', () => ({ SecureCardBody: () => null }));

const props: SecureCardProps = {
  locale: 'es',
  card: 'enableTwoFactor',
  user: { name: 'Ada', hasPassword: true },
};

// Callbacks the card hands to its body.
interface BodyProps {
  onDone: () => void;
  onCancel: () => void;
}

/** Reads the props of the first element of a type in the mounted tree. */
function propsOf<P = Record<string, unknown>>(root: unknown, type: unknown): P {
  return findAll(root as never, type)[0].props as P;
}

describe('SecureCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the heading and the core piece while open', () => {
    const hook = mountComponent(SecureCard, props);
    const copy = agentMessages.es.secureCard.enableTwoFactor;

    expect(propsOf<{ 'aria-label': string }>(hook.current, Panel)['aria-label']).toBe(copy.title);
    expect(propsOf(hook.current, PanelHeading)).toMatchObject({
      title: copy.title,
      description: copy.description,
    });
    expect(propsOf(hook.current, SecureCardBody)).toMatchObject({
      locale: 'es',
      card: 'enableTwoFactor',
      user: props.user,
    });
  });

  it('collapses to a done confirmation and refreshes the route', () => {
    const hook = mountComponent(SecureCard, props);
    propsOf<BodyProps>(hook.current, SecureCardBody).onDone();

    expect(JSON.stringify(hook.current)).toContain(
      agentMessages.es.secureCard.enableTwoFactor.done,
    );
    expect(findAll(hook.current, SecureCardBody)).toHaveLength(0);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it('collapses to a cancelled confirmation without refreshing', () => {
    const hook = mountComponent(SecureCard, { ...props, card: 'deleteAccount' });
    propsOf<BodyProps>(hook.current, SecureCardBody).onCancel();

    expect(JSON.stringify(hook.current)).toContain(
      agentMessages.es.secureCard.deleteAccount.cancelled,
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
