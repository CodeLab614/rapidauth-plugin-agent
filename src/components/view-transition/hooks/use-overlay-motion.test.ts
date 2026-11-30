import type * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOverlayMotion } from './use-overlay-motion';

// Shared mocks: effects run synchronously and their cleanups are kept.
const mocks = vi.hoisted(() => ({
  reduced: false,
  cleanups: [] as (() => void)[],
  ctx: { revert: vi.fn() },
  tween: { kill: vi.fn() },
  gsap: { from: vi.fn(), to: vi.fn(), context: vi.fn() },
}));

vi.mock('gsap', () => ({ gsap: mocks.gsap, default: mocks.gsap }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => mocks.reduced }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  const run = (effect: () => void | (() => void)) => {
    const cleanup = effect();
    if (cleanup) {
      mocks.cleanups.push(cleanup);
    }
  };
  return { ...actual, useLayoutEffect: run, useEffect: run };
});

/** Builds ref objects holding fake elements. */
function refs(withElements = true) {
  return {
    overlayRef: { current: withElements ? ({} as HTMLDivElement) : null },
    cardRef: { current: withElements ? ({} as HTMLDivElement) : null },
  };
}

describe('useOverlayMotion', () => {
  beforeEach(() => {
    mocks.reduced = false;
    mocks.cleanups.length = 0;
    mocks.ctx.revert.mockClear();
    mocks.tween.kill.mockClear();
    mocks.gsap.from.mockReset();
    mocks.gsap.to.mockReset().mockReturnValue(mocks.tween);
    mocks.gsap.context.mockReset().mockImplementation((fn: () => void) => {
      fn();
      return mocks.ctx;
    });
  });

  it('fades the overlay in and lifts the card, reverting on cleanup', () => {
    useOverlayMotion({ ...refs(), closing: false, onClosed: vi.fn() });
    expect(mocks.gsap.from).toHaveBeenCalledTimes(2);
    expect(mocks.gsap.from.mock.calls[0][1]).toMatchObject({ autoAlpha: 0 });
    expect(mocks.gsap.from.mock.calls[1][1]).toMatchObject({ y: 14, scale: 0.98, autoAlpha: 0 });
    expect(mocks.gsap.to).not.toHaveBeenCalled();
    mocks.cleanups.forEach((cleanup) => cleanup());
    expect(mocks.ctx.revert).toHaveBeenCalled();
  });

  it('does not animate in with reduced motion or without elements', () => {
    mocks.reduced = true;
    useOverlayMotion({ ...refs(), closing: false, onClosed: vi.fn() });
    mocks.reduced = false;
    useOverlayMotion({ ...refs(false), closing: false, onClosed: vi.fn() });
    expect(mocks.gsap.context).not.toHaveBeenCalled();
  });

  it('fades out when closing and reports closed when the tween completes', () => {
    const onClosed = vi.fn();
    useOverlayMotion({ ...refs(), closing: true, onClosed });
    const vars = mocks.gsap.to.mock.calls[0][1];
    expect(vars.autoAlpha).toBe(0);
    expect(vars.onComplete).toBe(onClosed);
    mocks.cleanups.forEach((cleanup) => cleanup());
    expect(mocks.tween.kill).toHaveBeenCalled();
  });

  it('reports closed at once with reduced motion or without an overlay', () => {
    const onClosed = vi.fn();
    mocks.reduced = true;
    useOverlayMotion({ ...refs(), closing: true, onClosed });
    expect(onClosed).toHaveBeenCalledTimes(1);
    mocks.reduced = false;
    useOverlayMotion({ ...refs(false), closing: true, onClosed });
    expect(onClosed).toHaveBeenCalledTimes(2);
    expect(mocks.gsap.to).not.toHaveBeenCalled();
  });
});
