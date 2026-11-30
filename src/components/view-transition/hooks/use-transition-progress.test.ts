import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VIEW_TRANSITION_DURATION_MS,
  VIEW_TRANSITION_HOLD_PROGRESS,
  VIEW_TRANSITION_REDUCED_DURATION_MS,
} from '../constants';
import { useTransitionProgress } from './use-transition-progress';

// Minimal hook runtime so the hook runs in the node test environment.
const rt = vi.hoisted(() => ({
  slots: [] as unknown[],
  index: 0,
  pending: [] as (() => void)[],
  cleanups: [] as (undefined | (() => void))[],
  reduced: false,
  tweens: [] as { target: { value: number }; vars: Record<string, unknown>; kill: () => void }[],
  rerender: (): void => undefined,
}));

vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => rt.reduced }));
vi.mock('gsap', () => {
  const gsap = {
    to: (target: { value: number }, vars: Record<string, unknown>) => {
      const tween = { target, vars, kill: vi.fn() };
      rt.tweens.push(tween);
      return tween;
    },
  };
  return { gsap, default: gsap };
});
vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const i = rt.index;
    rt.index += 1;
    if (!(i in rt.slots)) {
      rt.slots[i] = initial;
    }
    return [
      rt.slots[i],
      (value: unknown) => {
        rt.slots[i] = value;
        rt.rerender();
      },
    ];
  },
  useRef: (initial: unknown) => {
    const i = rt.index;
    rt.index += 1;
    if (!(i in rt.slots)) {
      rt.slots[i] = { current: initial };
    }
    return rt.slots[i];
  },
  useEffect: (effect: () => undefined | (() => void), deps: unknown[]) => {
    const i = rt.index;
    rt.index += 1;
    const prev = rt.slots[i] as { deps: unknown[] } | undefined;
    if (
      prev &&
      prev.deps.length === deps.length &&
      prev.deps.every((d, n) => Object.is(d, deps[n]))
    ) {
      return;
    }
    rt.slots[i] = { deps };
    rt.pending.push(() => {
      rt.cleanups[i]?.();
      rt.cleanups[i] = effect();
    });
  },
}));

type Result = ReturnType<typeof useTransitionProgress>;

/** Mounts the hook and lets tests change its props between renders. */
function mount(initial: { settled: boolean; onComplete: () => void }) {
  rt.slots = [];
  rt.cleanups = [];
  rt.pending = [];
  rt.tweens = [];
  let props = initial;
  let result = undefined as unknown as Result;
  const render = () => {
    rt.index = 0;
    // eslint-disable-next-line react-hooks/rules-of-hooks
    result = useTransitionProgress(props);
    rt.pending.splice(0).forEach((run) => run());
  };
  rt.rerender = render;
  render();
  return {
    get current() {
      return result;
    },
    setProps: (next: { settled: boolean; onComplete: () => void }) => {
      props = next;
      render();
    },
    unmount: () => rt.cleanups.forEach((cleanup) => cleanup?.()),
  };
}

describe('useTransitionProgress', () => {
  beforeEach(() => {
    rt.reduced = false;
  });

  it('runs to the hold point over the full duration and reports progress', () => {
    const hook = mount({ settled: false, onComplete: vi.fn() });
    expect(hook.current).toMatchObject({
      progress: 0,
      durationMs: VIEW_TRANSITION_DURATION_MS,
      reducedMotion: false,
    });
    const tween = rt.tweens[0];
    expect(tween.vars.value).toBe(VIEW_TRANSITION_HOLD_PROGRESS);
    expect(tween.vars.duration).toBeCloseTo((VIEW_TRANSITION_DURATION_MS * 0.94) / 1000);

    tween.target.value = 0.5;
    (tween.vars.onUpdate as () => void)();
    expect(hook.current.progress).toBe(0.5);
  });

  it('uses the shorter duration with reduced motion', () => {
    rt.reduced = true;
    const hook = mount({ settled: false, onComplete: vi.fn() });
    expect(hook.current.durationMs).toBe(VIEW_TRANSITION_REDUCED_DURATION_MS);
    expect(hook.current.reducedMotion).toBe(true);
  });

  it('waits at the hold point until settled, then finishes and completes once', () => {
    const onComplete = vi.fn();
    const hook = mount({ settled: false, onComplete });
    (rt.tweens[0].vars.onComplete as () => void)();
    expect(rt.tweens).toHaveLength(1);
    expect(onComplete).not.toHaveBeenCalled();

    hook.setProps({ settled: true, onComplete });
    const finish = rt.tweens[1];
    expect(finish.vars.value).toBe(1);
    finish.target.value = 1;
    (finish.vars.onUpdate as () => void)();
    expect(hook.current.progress).toBe(1);

    (finish.vars.onComplete as () => void)();
    (finish.vars.onComplete as () => void)();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('does not finish when settled arrives before the hold point is reached', () => {
    const onComplete = vi.fn();
    mount({ settled: true, onComplete });
    expect(rt.tweens).toHaveLength(1);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('calls the latest onComplete and kills tweens on unmount', () => {
    const first = vi.fn();
    const second = vi.fn();
    const hook = mount({ settled: false, onComplete: first });
    (rt.tweens[0].vars.onComplete as () => void)();
    hook.setProps({ settled: true, onComplete: second });
    (rt.tweens[1].vars.onComplete as () => void)();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    hook.unmount();
    expect(rt.tweens[0].kill).toHaveBeenCalled();
    expect(rt.tweens[1].kill).toHaveBeenCalled();
  });
});
