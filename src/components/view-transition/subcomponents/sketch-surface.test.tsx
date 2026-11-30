import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SketchSurface } from './sketch-surface';

describe('SketchSurface', () => {
  it('draws a filled block and an inset outline with the default radius', () => {
    const html = renderToStaticMarkup(
      <svg>
        <SketchSurface x={10} y={20} width={30} height={40} fill="red" />
      </svg>,
    );
    expect(html).toContain('data-sketch="block"');
    expect(html).toContain('fill="red"');
    expect(html).toContain('rx="9"');
    expect(html).toContain('data-sketch="outline"');
    expect(html).toContain('x="10.5"');
    expect(html).toContain('width="29"');
  });

  it('honors a custom radius', () => {
    const html = renderToStaticMarkup(
      <svg>
        <SketchSurface x={0} y={0} width={10} height={10} radius={4} fill="blue" />
      </svg>,
    );
    expect(html).toContain('rx="4"');
  });
});
