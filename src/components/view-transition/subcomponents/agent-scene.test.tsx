import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AgentScene } from './agent-scene';

describe('AgentScene', () => {
  it('renders the workspace surfaces and details', () => {
    const html = renderToStaticMarkup(
      <svg>
        <AgentScene />
      </svg>,
    );
    expect(html).toContain('data-sketch="block"');
    expect(html).toContain('data-sketch="outline"');
    expect(html).toContain('data-sketch="detail"');
  });
});
