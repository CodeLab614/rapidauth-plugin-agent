import type * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSketchMotion } from './use-sketch-motion';

// Shared mocks: layout effects run synchronously and their cleanups are kept.
const mocks = vi.hoisted(() => {
  const timeline: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const name of ['fromTo', 'from', 'to']) {
    timeline[name] = vi.fn(() => timeline);
  }
  return {
    cleanups: [] as (() => void)[],
    ctx: { revert: vi.fn() },
    timeline,
    gsap: {
      context: vi.fn(),
      timeline: vi.fn(),
      utils: { selector: vi.fn() },
    },
  };
});

vi.mock('gsap', () => ({ gsap: mocks.gsap, default: mocks.gsap }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useLayoutEffect: (effect: () => void | (() => void)) => {
      const cleanup = effect();
      if (cleanup) {
        mocks.cleanups.push(cleanup);
      }
    },
  };
});

describe('useSketchMotion', () => {
  beforeEach(() => {
    mocks.cleanups.length = 0;
    mocks.ctx.revert.mockClear();
    Object.values(mocks.timeline).forEach((fn) => fn.mockClear());
    mocks.gsap.timeline.mockReset().mockReturnValue(mocks.timeline);
    mocks.gsap.utils.selector.mockReset().mockReturnValue((query: string) => query);
    mocks.gsap.context.mockReset().mockImplementation((fn: () => void) => {
      fn();
      return mocks.ctx;
    });
  });

  it('builds the blueprint timeline scaled to the duration and reverts on cleanup', () => {
    const svg = {} as SVGSVGElement;
    useSketchMotion({ svgRef: { current: svg }, durationMs: 5000, reducedMotion: false });

    expect(mocks.gsap.utils.selector).toHaveBeenCalledWith(svg);
    expect(mocks.timeline.fromTo).toHaveBeenCalledTimes(3);
    expect(mocks.timeline.from).toHaveBeenCalledTimes(3);
    expect(mocks.timeline.to).toHaveBeenCalledTimes(2);
    const [target, , vars] = mocks.timeline.fromTo.mock.calls[0];
    expect(target).toBe('[data-sketch="outline"]');
    expect(vars.duration).toBeCloseTo(5 * 0.26);

    mocks.cleanups.forEach((cleanup) => cleanup());
    expect(mocks.ctx.revert).toHaveBeenCalled();
  });

  it('does nothing with reduced motion or without an svg', () => {
    useSketchMotion({
      svgRef: { current: {} as SVGSVGElement },
      durationMs: 1,
      reducedMotion: true,
    });
    useSketchMotion({ svgRef: { current: null }, durationMs: 1, reducedMotion: false });
    expect(mocks.gsap.context).not.toHaveBeenCalled();
  });
});
