import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DashboardScene } from './dashboard-scene';

describe('DashboardScene', () => {
  it('renders four metric cards with their details', () => {
    const html = renderToStaticMarkup(
      <svg>
        <DashboardScene />
      </svg>,
    );
    expect(html.match(/data-sketch="block"/g)!.length).toBeGreaterThanOrEqual(4);
    expect(html).toContain('data-sketch="detail"');
  });
});
