import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarkdownMessage } from './markdown-message';

describe('MarkdownMessage', () => {
  it('renders bold, lists, links, code and headings instead of raw Markdown', () => {
    const html = renderToStaticMarkup(
      <MarkdownMessage
        content={[
          '## Lo que sí puedo hacer',
          '',
          '- **Perfil:** ver tu nombre',
          '- *Sesiones* activas',
          '',
          '1. Uno',
          '2. Dos',
          '',
          'Usa `getUsers` o visita [RapidAuth](https://example.com).',
          '',
          '```',
          'const a = 1;',
          '```',
          '',
          '> Nota',
          '',
          '---',
        ].join('\n')}
      />,
    );

    expect(html).not.toContain('**');
    expect(html).toContain('<strong class="font-medium">Perfil:</strong>');
    expect(html).toContain('<em class="italic">Sesiones</em>');
    expect(html).toContain('<ul');
    expect(html).toContain('<ol');
    expect(html).toContain('<h3 class="text-[15px] font-medium">Lo que sí puedo hacer</h3>');
    expect(html).toContain('href="https://example.com" target="_blank" rel="noreferrer"');
    expect(html).toContain('>getUsers</code>');
    expect(html).toContain('<pre');
    expect(html).toContain('<blockquote');
    expect(html).toContain('<hr');
  });

  it('renders GitHub tables and every heading level', () => {
    const html = renderToStaticMarkup(
      <MarkdownMessage
        content={'# Uno\n\n### Tres\n\n#### Cuatro\n\n| A | B |\n| - | - |\n| 1 | 2 |'}
      />,
    );

    expect(html).toContain('<table');
    expect(html).toContain('<th');
    expect(html).toContain('<td');
    expect(html).toContain('<h4 class="text-sm font-medium">Tres</h4>');
    expect(html).toContain('<h4 class="text-sm font-medium">Cuatro</h4>');
  });

  it('never renders raw HTML written by the model', () => {
    const html = renderToStaticMarkup(
      <MarkdownMessage content='Hola <script>alert(1)</script><img src=x onerror="alert(1)">' />,
    );

    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).toContain('Hola');
  });
});
