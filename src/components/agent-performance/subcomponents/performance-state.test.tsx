import type { ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import { agentMessages } from '../../../messages';
import { findAll, mountComponent } from '../../../testing/react-hook-runtime';
import { PerformanceState } from './performance-state';

vi.mock('@/components/panel', () => ({ Panel: 'section' }));
vi.mock('@/components/panel-heading', () => ({ PanelHeading: 'header' }));
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));

const mount = (status: ComponentProps<typeof PerformanceState>['status']) =>
  mountComponent(PerformanceState, {
    status,
    locale: 'es',
    isPending: false,
    onRetry: vi.fn(),
    gatewayVersion: status === 'gateway_old' ? '0.5.0' : undefined,
  });

it('explains the setup requirement and links to its instructions', () => {
  const { current } = mount('not_configured');
  const headings = findAll(current, 'header') as unknown as { props: Record<string, unknown> }[];
  const links = findAll(current, 'a') as unknown as { props: Record<string, unknown> }[];
  expect(headings[0].props.title).toBe(agentMessages.es.performance.empty.notConfiguredTitle);
  expect(links[0].props.href).toBe(
    'https://github.com/CodeLab614/rapidauth-plugin-agent#langfuse-configuration',
  );
  expect(findAll(current, 'button')).toHaveLength(0);
});

it('explains the minimum version and offers a retry for recoverable errors', () => {
  const oldGateway = mount('gateway_old');
  const oldHeading = findAll(oldGateway.current, 'header')[0] as unknown as {
    props: Record<string, unknown>;
  };
  expect(oldHeading.props.description).toContain('0.5.0');
  expect(findAll(oldGateway.current, 'button')).toHaveLength(1);

  const unknownVersion = mountComponent(PerformanceState, {
    status: 'gateway_old',
    locale: 'es',
    isPending: false,
    onRetry: vi.fn(),
  });
  const unknownHeading = findAll(unknownVersion.current, 'header')[0] as unknown as {
    props: Record<string, unknown>;
  };
  expect(unknownHeading.props.description).toContain('()');

  const error = mount('error');
  const button = findAll(error.current, 'button')[0] as unknown as {
    props: Record<string, unknown>;
  };
  expect(button.props.disabled).toBe(false);
  expect(error.current).toBeDefined();
});

it('disables retry while a fresh report is loading', () => {
  const { current } = mountComponent(PerformanceState, {
    status: 'error',
    locale: 'en',
    isPending: true,
    onRetry: vi.fn(),
  });
  const button = findAll(current, 'button')[0] as unknown as {
    props: Record<string, unknown>;
  };
  expect(button.props.disabled).toBe(true);
});
