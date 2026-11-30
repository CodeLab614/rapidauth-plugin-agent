import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TransitionSteps } from './transition-steps';

const steps = ['One', 'Two', 'Three'];

describe('TransitionSteps', () => {
  it('marks earlier steps done, the current one running and later ones pending', () => {
    const html = renderToStaticMarkup(
      <TransitionSteps steps={steps} activeStep={1} complete={false} />,
    );
    expect(html).toContain('One');
    expect(html).toContain('Three');
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toContain('lucide-check');
    expect(html).toContain('animate-spin');
    expect(html).toContain('bg-muted-foreground/40');
  });

  it('marks every step done when complete', () => {
    const html = renderToStaticMarkup(<TransitionSteps steps={steps} activeStep={1} complete />);
    expect(html.match(/lucide-check/g)).toHaveLength(3);
    expect(html).not.toContain('aria-current');
    expect(html).not.toContain('animate-spin');
  });
});
