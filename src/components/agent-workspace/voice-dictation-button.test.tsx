import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../../messages';
import { VoiceDictationButton } from './voice-dictation-button';

describe('VoiceDictationButton', () => {
  it.each(['en', 'es'] as const)(
    'renders a disabled button with localized unsupported copy when speech recognition is unavailable in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <VoiceDictationButton
          locale={locale}
          isSupported={false}
          isListening={false}
          disabled={false}
          onToggle={vi.fn()}
        />,
      );
      const { voice } = agentMessages[locale].chat;

      expect(html).toContain('disabled=""');
      expect(html).toContain(`aria-label="${voice.unsupported}"`);
      expect(html).toContain(`title="${voice.unsupported}"`);
      expect(html).toContain('data-variant="piece"');
      expect(html).toContain('data-size="icon"');
      expect(html).not.toContain('aria-pressed');
    },
  );

  it.each(['en', 'es'] as const)(
    'renders the idle start button when supported and not listening in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <VoiceDictationButton
          locale={locale}
          isSupported
          isListening={false}
          disabled={false}
          onToggle={vi.fn()}
        />,
      );
      const { voice } = agentMessages[locale].chat;

      expect(html).toContain(`aria-label="${voice.startButton}"`);
      expect(html).toContain(`title="${voice.startButton}"`);
      expect(html).toContain('aria-pressed="false"');
      expect(html).toContain('data-variant="piece"');
      expect(html).toContain('data-size="icon"');
      expect(html).not.toContain('disabled=""');
    },
  );

  it.each(['en', 'es'] as const)(
    'renders the active destructive stop button when listening in %s',
    (locale) => {
      const html = renderToStaticMarkup(
        <VoiceDictationButton
          locale={locale}
          isSupported
          isListening
          disabled={false}
          onToggle={vi.fn()}
        />,
      );
      const { voice } = agentMessages[locale].chat;

      expect(html).toContain(`aria-label="${voice.stopButton}"`);
      expect(html).toContain(`title="${voice.stopButton}"`);
      expect(html).toContain('aria-pressed="true"');
      expect(html).toContain('data-variant="destructive"');
      expect(html).toContain('data-size="icon"');
    },
  );

  it('respects the disabled prop when supported', () => {
    const html = renderToStaticMarkup(
      <VoiceDictationButton
        locale="en"
        isSupported
        isListening={false}
        disabled
        onToggle={vi.fn()}
      />,
    );

    expect(html).toContain('disabled=""');
    expect(html).toContain('aria-pressed="false"');
  });
});
