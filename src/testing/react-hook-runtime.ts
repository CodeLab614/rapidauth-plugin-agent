import type * as React from 'react';

// Mutable state of the fake React runtime shared by one mounted component.
export const runtime = {
  slots: [] as unknown[],
  index: 0,
  pending: [] as (() => void)[],
  cleanups: [] as (undefined | (() => void))[],
  rendering: false,
  dirty: false,
  rerender: (): void => undefined,
};

// Dependency list of one effect or memo slot.
type Deps = readonly unknown[] | undefined;

/** Tells whether two dependency lists are equal (an undefined list never is). */
function sameDeps(previous: Deps, next: Deps): boolean {
  return (
    previous !== undefined &&
    next !== undefined &&
    previous.length === next.length &&
    previous.every((value, index) => Object.is(value, next[index]))
  );
}

/** Takes the next slot index for the current render. */
function nextIndex(): number {
  const { index } = runtime;
  runtime.index += 1;
  return index;
}

/** Fake useState: keeps values in slots; render-phase updates re-render at once. */
function useState(initial: unknown) {
  const i = nextIndex();
  if (!(i in runtime.slots)) {
    runtime.slots[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
  }
  const set = (value: unknown) => {
    const next =
      typeof value === 'function'
        ? (value as (previous: unknown) => unknown)(runtime.slots[i])
        : value;
    if (Object.is(next, runtime.slots[i])) {
      return;
    }
    runtime.slots[i] = next;
    if (runtime.rendering) {
      runtime.dirty = true;
    } else {
      runtime.rerender();
    }
  };
  return [runtime.slots[i], set];
}

/** Fake useRef: a stable object per slot. */
function useRef(initial: unknown) {
  const i = nextIndex();
  if (!(i in runtime.slots)) {
    runtime.slots[i] = { current: initial };
  }
  return runtime.slots[i];
}

/** Fake useCallback and useMemo: recompute only when dependencies change. */
function memoize(factory: () => unknown, deps: Deps, isCallback: boolean) {
  const i = nextIndex();
  const previous = runtime.slots[i] as { deps: Deps; value: unknown } | undefined;
  if (previous && sameDeps(previous.deps, deps)) {
    return previous.value;
  }
  const value = isCallback ? factory : factory();
  runtime.slots[i] = { deps, value };
  return value;
}

/** Fake useEffect: queues the effect after render and runs the previous cleanup first. */
function useEffect(effect: () => undefined | (() => void), deps?: Deps) {
  const i = nextIndex();
  const previous = runtime.slots[i] as { deps: Deps } | undefined;
  if (previous && sameDeps(previous.deps, deps)) {
    return;
  }
  runtime.slots[i] = { deps };
  runtime.pending.push(() => {
    runtime.cleanups[i]?.();
    runtime.cleanups[i] = effect();
  });
}

// Drop-in replacement for the parts of React that components and hooks use.
export const reactMock = {
  useState,
  useRef,
  useEffect,
  useLayoutEffect: useEffect,
  useTransition: () => [false, (callback: () => void) => callback()],
  useCallback: (fn: unknown, deps: Deps) => memoize(fn as () => unknown, deps, true),
  useMemo: (factory: () => unknown, deps: Deps) => memoize(factory, deps, false),
};

// Handle of a mounted function component.
export interface MountedComponent<R> {
  readonly current: R;
  rerender: () => void;
  unmount: () => void;
}

/**
 * Calls a function component with the fake React runtime, re-rendering after
 * state changes and running effects after each render, so tests can read the
 * returned element tree and invoke the callbacks it holds.
 */
export function mountComponent<P, R>(component: (props: P) => R, props: P): MountedComponent<R> {
  runtime.slots = [];
  runtime.cleanups = [];
  runtime.pending = [];
  let result = undefined as unknown as R;
  const render = () => {
    do {
      runtime.dirty = false;
      runtime.index = 0;
      runtime.rendering = true;
      try {
        result = component(props);
      } finally {
        runtime.rendering = false;
      }
    } while (runtime.dirty);
    runtime.pending.splice(0).forEach((run) => run());
  };
  runtime.rerender = render;
  render();
  return {
    get current() {
      return result;
    },
    rerender: render,
    unmount: () => runtime.cleanups.forEach((cleanup) => cleanup?.()),
  };
}

/** Collects every element of a type from a React element tree, children included. */
export function findAll(node: React.ReactNode, type: unknown): React.ReactElement[] {
  const found: React.ReactElement[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value && typeof value === 'object' && 'props' in value) {
      const element = value as React.ReactElement<{ children?: unknown }>;
      if (element.type === type) {
        found.push(element);
      }
      visit(element.props.children);
    }
  };
  visit(node);
  return found;
}

/** Waits for pending microtasks (promise chains) to settle. */
export async function flushPromises(): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
}
