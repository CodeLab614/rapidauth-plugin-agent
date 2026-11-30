import type * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusNotice } from '@/components/status-notice';
import { Segmented } from '@/components/segmented';
import { findAll, flushPromises, mountComponent } from '../testing/react-hook-runtime';
import { agentMessages } from '../messages';
import { DashboardViewTogglePanel } from './dashboard-view-toggle-panel';

const mocks = vi.hoisted(() => ({
  isSwitching: false,
  switchView: vi.fn(),
}));

vi.mock('react', async () => {
  const actual = await vi.importActual('react');
  const { reactMock } = await import('../testing/react-hook-runtime');
  return { ...actual, ...reactMock };
});
vi.mock('./view-transition', () => ({
  useViewSwitch: () => ({ switchView: mocks.switchView, isSwitching: mocks.isSwitching }),
}));

/** Mounts the dashboard view panel with the fake React runtime. */
function mount(currentView: 'dashboard' | 'agent', hasProviderKeys = true) {
  return mountComponent(DashboardViewTogglePanel, {
    locale: 'en',
    currentView,
    hasProviderKeys,
  });
}

/** Returns the props attached to the first matching element in the panel tree. */
function propsOf<T>(tree: React.ReactNode, type: unknown): T {
  return findAll(tree, type)[0].props as T;
}

/** Invokes the segmented callback and waits for its asynchronous transition result. */
async function changeView(panel: ReturnType<typeof mount>, value: string) {
  propsOf<{ onValueChange: (nextValue: string) => void }>(panel.current, Segmented).onValueChange(
    value,
  );
  await flushPromises();
}

describe('DashboardViewTogglePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isSwitching = false;
    mocks.switchView.mockResolvedValue(null);
  });

  it('shows the classic view as active when the dashboard is selected', () => {
    const panel = mount('dashboard');

    expect(JSON.stringify(panel.current)).toContain(agentMessages.en.viewToggle.activeDashboard);
    expect(propsOf<{ value: string; disabled: boolean }>(panel.current, Segmented)).toMatchObject({
      value: 'dashboard',
      disabled: false,
    });
  });

  it('shows the agent view as active when the agent is selected', () => {
    const panel = mount('agent');

    expect(JSON.stringify(panel.current)).toContain(agentMessages.en.viewToggle.activeAgent);
  });

  it('forces dashboard mode and disables switching when provider keys are missing', () => {
    const panel = mount('agent', false);

    expect(propsOf<{ value: string; disabled: boolean }>(panel.current, Segmented)).toMatchObject({
      value: 'dashboard',
      disabled: true,
    });
    expect(JSON.stringify(panel.current)).toContain(
      agentMessages.en.viewToggle.requiresProviderDescription,
    );
  });

  it('ignores a request for the already active view', async () => {
    const panel = mount('dashboard');
    await changeView(panel, 'dashboard');

    expect(mocks.switchView).not.toHaveBeenCalled();
  });

  it('ignores view changes while another transition is running', async () => {
    mocks.isSwitching = true;
    const panel = mount('dashboard');
    await changeView(panel, 'agent');

    expect(mocks.switchView).not.toHaveBeenCalled();
  });

  it('rejects switching into agent mode until a provider key is connected', async () => {
    const panel = mount('dashboard', false);
    await changeView(panel, 'agent');

    expect(propsOf<{ title: string }>(panel.current, StatusNotice).title).toBe(
      agentMessages.en.errors.providerRequired,
    );
    expect(mocks.switchView).not.toHaveBeenCalled();
  });

  it('switches to agent mode and navigates to the dashboard root', async () => {
    const panel = mount('dashboard');
    await changeView(panel, 'agent');

    expect(mocks.switchView).toHaveBeenCalledWith('agent', { navigateTo: '/dashboard' });
  });

  it('switches to dashboard mode without an explicit navigation path', async () => {
    const panel = mount('agent');
    await changeView(panel, 'dashboard');

    expect(mocks.switchView).toHaveBeenCalledWith('dashboard', { navigateTo: undefined });
  });

  it('maps an unknown segmented value to dashboard mode', async () => {
    const panel = mount('agent');
    await changeView(panel, 'invalid');

    expect(mocks.switchView).toHaveBeenCalledWith('dashboard', { navigateTo: undefined });
  });

  it('shows a transition failure and clears it after a later successful switch', async () => {
    mocks.switchView.mockResolvedValueOnce('Could not switch');
    const panel = mount('dashboard');
    const change = () => changeView(panel, 'agent');

    await change();
    expect(propsOf<{ title: string }>(panel.current, StatusNotice).title).toBe('Could not switch');
    await change();
    expect(findAll(panel.current, StatusNotice)).toHaveLength(0);
  });
});
