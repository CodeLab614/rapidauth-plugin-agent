import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../../../messages';
import { VIEW_TRANSITION_SETTLE_MS } from '../constants';
import { useViewSwitch } from './use-view-switch';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  setIsSwitching: vi.fn(),
  setDashboardViewAction: vi.fn(),
  startViewTransition: vi.fn(),
  transition: { complete: vi.fn(), close: vi.fn() },
}));

vi.mock('react', () => ({
  useState: (initial: unknown) => [initial, mocks.setIsSwitching],
  useCallback: (fn: unknown) => fn,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock('../../../actions/conversations', () => ({
  setDashboardViewAction: mocks.setDashboardViewAction,
}));
vi.mock('../start-view-transition', () => ({ startViewTransition: mocks.startViewTransition }));

describe('useViewSwitch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.startViewTransition.mockReturnValue(mocks.transition);
    mocks.transition.complete.mockResolvedValue(undefined);
  });

  it('saves the view, waits for the animation, refreshes and closes after the settle delay', async () => {
    mocks.setDashboardViewAction.mockResolvedValue({ response: 'success' });
    const { switchView, isSwitching } = useViewSwitch('en');

    expect(isSwitching).toBe(false);
    expect(await switchView('dashboard')).toBeNull();

    expect(mocks.startViewTransition).toHaveBeenCalledWith({ locale: 'en', target: 'dashboard' });
    expect(mocks.setDashboardViewAction).toHaveBeenCalledWith({ view: 'dashboard' });
    expect(mocks.transition.complete).toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(mocks.transition.close).toHaveBeenCalledWith(VIEW_TRANSITION_SETTLE_MS);
    expect(mocks.setIsSwitching.mock.calls).toEqual([[true], [false]]);
  });

  it('opens the requested route before refreshing', async () => {
    mocks.setDashboardViewAction.mockResolvedValue({ response: 'success' });
    const { switchView } = useViewSwitch('es');

    await switchView('agent', { navigateTo: '/dashboard/extensions/agent' });

    expect(mocks.push).toHaveBeenCalledWith('/dashboard/extensions/agent');
    expect(mocks.push.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.refresh.mock.invocationCallOrder[0],
    );
  });

  it('closes at once and returns the message when the action fails', async () => {
    mocks.setDashboardViewAction.mockResolvedValue({ response: 'error', message: 'Nope' });
    const { switchView } = useViewSwitch('en');

    expect(await switchView('agent')).toBe('Nope');
    expect(mocks.transition.close).toHaveBeenCalledWith();
    expect(mocks.transition.complete).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.setIsSwitching).toHaveBeenLastCalledWith(false);
  });

  it('returns the localized unexpected error when something throws', async () => {
    mocks.setDashboardViewAction.mockRejectedValue(new Error('boom'));
    const { switchView } = useViewSwitch('es');

    expect(await switchView('agent')).toBe(agentMessages.es.errors.unexpected);
    expect(mocks.transition.close).toHaveBeenCalledWith();
    expect(mocks.setIsSwitching).toHaveBeenLastCalledWith(false);
  });
});
