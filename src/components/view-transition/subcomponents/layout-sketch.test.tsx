import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LayoutSketch } from './layout-sketch';

const mocks = vi.hoisted(() => ({ useSketchMotion: vi.fn() }));

vi.mock('../hooks/use-sketch-motion', () => ({ useSketchMotion: mocks.useSketchMotion }));
vi.mock('./agent-scene', () => ({ AgentScene: () => <g data-testid="agent-scene" /> }));
vi.mock('./dashboard-scene', () => ({ DashboardScene: () => <g data-testid="dashboard-scene" /> }));

describe('LayoutSketch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the agent scene and drives the sketch motion', () => {
    const html = renderToStaticMarkup(
      <LayoutSketch target="agent" durationMs={5000} reducedMotion={false} />,
    );
    expect(html).toContain('viewBox="0 0 320 200"');
    expect(html).toContain('agent-scene');
    expect(html).not.toContain('dashboard-scene');
    expect(mocks.useSketchMotion).toHaveBeenCalledWith(
      expect.objectContaining({ durationMs: 5000, reducedMotion: false }),
    );
  });

  it('renders the dashboard scene', () => {
    const html = renderToStaticMarkup(
      <LayoutSketch target="dashboard" durationMs={1200} reducedMotion />,
    );
    expect(html).toContain('dashboard-scene');
    expect(html).not.toContain('agent-scene');
  });
});
