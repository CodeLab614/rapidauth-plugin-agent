'use client';

import { createRoot } from 'react-dom/client';
import type { StartViewTransitionOptions, ViewTransitionHandle } from './types';
import { ViewTransition } from './view-transition';

/**
 * Mounts the view transition overlay in its own React root on `document.body`.
 * Switching views swaps the whole dashboard shell and remounts every page, so
 * an overlay inside the page would vanish halfway; its own root survives that
 * and leaves only when the caller closes it.
 */
export function startViewTransition({
  locale,
  target,
}: StartViewTransitionOptions): ViewTransitionHandle {
  const container = document.createElement('div');
  container.dataset.slot = 'agent-view-transition';
  document.body.appendChild(container);
  const root = createRoot(container);

  let settled = false;
  let closing = false;
  let removed = false;
  let resolveComplete: () => void = () => undefined;
  const completed = new Promise<void>((resolve) => {
    resolveComplete = resolve;
  });

  const remove = () => {
    if (removed) {
      return;
    }
    removed = true;
    root.unmount();
    container.remove();
  };

  const render = () => {
    root.render(
      <ViewTransition
        locale={locale}
        target={target}
        settled={settled}
        closing={closing}
        onComplete={resolveComplete}
        onClosed={remove}
      />,
    );
  };

  render();

  return {
    complete: () => {
      settled = true;
      render();
      return completed;
    },
    close: (delayMs = 0) => {
      window.setTimeout(() => {
        if (removed) {
          return;
        }
        closing = true;
        render();
      }, delayMs);
    },
  };
}
