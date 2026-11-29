import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../../messages';
import { SensitiveOutputBanner } from './sensitive-output-banner';

describe('SensitiveOutputBanner', () => {
  it('renders nothing when no sensitive outputs are present', () => {
    const html = renderToStaticMarkup(
      <SensitiveOutputBanner locale="en" items={[]} onDismiss={vi.fn()} />,
    );

    expect(html).toBe('');
  });

  it.each(['en', 'es'] as const)(
    'renders warning copy, sensitive values, copy button, and dismiss button in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <SensitiveOutputBanner
          locale={locale}
          items={[
            { key: 'temporaryPassword', value: 'Temp#9876!' },
            { key: 'recoveryCode', value: 'REC-1234' },
          ]}
          onDismiss={vi.fn()}
        />,
      );
      const { chat } = agentMessages[locale];

      expect(html).toContain(chat.sensitiveOutputTitle);
      expect(html).toContain(chat.sensitiveOutputDescription);
      expect(html).toContain(chat.copyButton);
      expect(html).toContain(chat.dismissButton);
      expect(html).toContain('temporaryPassword');
      expect(html).toContain('Temp#9876!');
      expect(html).toContain('recoveryCode');
      expect(html).toContain('REC-1234');
    },
  );
});
