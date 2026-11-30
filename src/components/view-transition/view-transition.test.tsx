import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../../messages';
import { ViewTransition } from './view-transition';

const mocks = vi.hoisted(() => ({
  progress: { progress: 0.5, durationMs: 5000, reducedMotion: false },
  useTransitionProgress: vi.fn(),
  useOverlayMotion: vi.fn(),
}));

vi.mock('./hooks/use-transition-progress', () => ({
  useTransitionProgress: mocks.useTransitionProgress,
}));
vi.mock('./hooks/use-overlay-motion', () => ({ useOverlayMotion: mocks.useOverlayMotion }));
vi.mock('./subcomponents/layout-sketch', () => ({
  LayoutSketch: ({ target }: { target: string }) => <svg data-testid={`sketch-${target}`} />,
}));

/** Renders the overlay with overridable props. */
function render(props: Partial<Parameters<typeof ViewTransition>[0]> = {}) {
  return renderToStaticMarkup(
    <ViewTransition
      locale="en"
      target="agent"
      settled={false}
      closing={false}
      onComplete={vi.fn()}
      onClosed={vi.fn()}
      {...props}
    />,
  );
}

describe('ViewTransition', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useTransitionProgress.mockReturnValue(mocks.progress);
  });

  it.each(['en', 'es'] as const)('renders the agent scene copy and progress in %s', (locale) => {
    const copy = agentMessages[locale].viewTransition;
    const html = render({ locale });

    expect(html).toContain('role="status"');
    expect(html).toContain(`aria-label="${copy.toAgent.title}"`);
    expect(html).toContain(copy.toAgent.description);
    expect(html).toContain(copy.toAgent.steps.third);
    expect(html).toContain('50%');
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain('scaleX(0.5)');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('sketch-agent');
  });

  it('renders the dashboard scene copy', () => {
    const html = render({ target: 'dashboard' });
    expect(html).toContain(agentMessages.en.viewTransition.toDashboard.title);
    expect(html).toContain('sketch-dashboard');
  });

  it('shows the finishing text while waiting at the hold point', () => {
    mocks.useTransitionProgress.mockReturnValue({ ...mocks.progress, progress: 0.94 });
    expect(render({ settled: false })).toContain(agentMessages.en.viewTransition.finishing);
    expect(render({ settled: true })).not.toContain(agentMessages.en.viewTransition.finishing);
  });

  it('marks the overlay not busy at 100 percent and wires the hooks', () => {
    mocks.useTransitionProgress.mockReturnValue({ ...mocks.progress, progress: 1 });
    const onComplete = vi.fn();
    const onClosed = vi.fn();
    const html = render({ onComplete, onClosed, closing: true, settled: true });

    expect(html).toContain('aria-busy="false"');
    expect(html).toContain('100%');
    expect(mocks.useTransitionProgress).toHaveBeenCalledWith({ settled: true, onComplete });
    expect(mocks.useOverlayMotion).toHaveBeenCalledWith(
      expect.objectContaining({ closing: true, onClosed }),
    );
  });
});
