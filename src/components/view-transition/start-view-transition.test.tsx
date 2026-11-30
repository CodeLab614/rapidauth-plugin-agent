import type * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startViewTransition } from './start-view-transition';

const mocks = vi.hoisted(() => ({
  render: vi.fn(),
  unmount: vi.fn(),
  createRoot: vi.fn(),
}));

vi.mock('react-dom/client', () => ({ createRoot: mocks.createRoot }));
vi.mock('./view-transition', () => ({ ViewTransition: () => null }));

// Props the overlay element receives on a render.
interface OverlayProps {
  settled: boolean;
  closing: boolean;
  locale: string;
  target: string;
  onComplete: () => void;
  onClosed: () => void;
}

/** Returns the props of the latest rendered overlay. */
function lastProps(): OverlayProps {
  const element = mocks.render.mock.calls.at(-1)?.[0] as React.ReactElement<OverlayProps>;
  return element.props;
}

describe('startViewTransition', () => {
  const container = { dataset: {} as Record<string, string>, remove: vi.fn() };
  const body = { appendChild: vi.fn() };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    container.dataset = {};
    mocks.createRoot.mockReturnValue({ render: mocks.render, unmount: mocks.unmount });
    vi.stubGlobal('document', { createElement: vi.fn(() => container), body });
    vi.stubGlobal('window', { setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('mounts a container in document.body and renders the overlay', () => {
    startViewTransition({ locale: 'en', target: 'agent' });

    expect(container.dataset.slot).toBe('agent-view-transition');
    expect(body.appendChild).toHaveBeenCalledWith(container);
    expect(mocks.createRoot).toHaveBeenCalledWith(container);
    expect(lastProps()).toMatchObject({
      locale: 'en',
      target: 'agent',
      settled: false,
      closing: false,
    });
  });

  it('complete() settles the overlay and resolves once the overlay reports completion', async () => {
    const handle = startViewTransition({ locale: 'es', target: 'dashboard' });
    let resolved = false;
    const promise = handle.complete().then(() => {
      resolved = true;
    });

    expect(lastProps().settled).toBe(true);
    await Promise.resolve();
    expect(resolved).toBe(false);

    lastProps().onComplete();
    await promise;
    expect(resolved).toBe(true);
  });

  it('close() fades the overlay out after the delay and onClosed unmounts and removes it', () => {
    const handle = startViewTransition({ locale: 'en', target: 'agent' });
    handle.close(700);

    vi.advanceTimersByTime(699);
    expect(lastProps().closing).toBe(false);
    vi.advanceTimersByTime(1);
    expect(lastProps().closing).toBe(true);

    lastProps().onClosed();
    expect(mocks.unmount).toHaveBeenCalledTimes(1);
    expect(container.remove).toHaveBeenCalledTimes(1);
  });

  it('closes immediately by default and is idempotent after removal', () => {
    const handle = startViewTransition({ locale: 'en', target: 'agent' });
    handle.close();
    vi.advanceTimersByTime(0);
    const { onClosed } = lastProps();
    expect(lastProps().closing).toBe(true);

    onClosed();
    onClosed();
    expect(mocks.unmount).toHaveBeenCalledTimes(1);
    expect(container.remove).toHaveBeenCalledTimes(1);

    const renders = mocks.render.mock.calls.length;
    handle.close();
    vi.advanceTimersByTime(0);
    expect(mocks.render.mock.calls.length).toBe(renders);
  });
});
