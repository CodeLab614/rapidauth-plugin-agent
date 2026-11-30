import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentMessages } from '../../messages';
import { VoiceDictationButton } from './voice-dictation-button';

const mocks = vi.hoisted(() => ({
  useAudioDictation: vi.fn(),
  useMicrophoneAvailability: vi.fn(),
  markUnavailable: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  useEffect: (effect: () => void) => effect(),
}));
vi.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <span data-testid="tooltip">{children}</span>
  ),
}));
vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }));
vi.mock('./hooks/use-microphone-availability', () => ({
  useMicrophoneAvailability: mocks.useMicrophoneAvailability,
}));
vi.mock('./hooks/use-audio-dictation', () => ({ useAudioDictation: mocks.useAudioDictation }));

/** Returns a dictation hook state with overrides. */
function state(overrides: Record<string, unknown> = {}) {
  return {
    isSupported: true,
    status: 'idle',
    level: 0,
    elapsedSeconds: 0,
    error: null,
    engine: null,
    toggle: vi.fn(),
    clearError: vi.fn(),
    ...overrides,
  };
}

describe('VoiceDictationButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useMicrophoneAvailability.mockReturnValue({
      status: 'available',
      reason: null,
      markUnavailable: mocks.markUnavailable,
    });
  });

  it('renders nothing when recording is unsupported', () => {
    mocks.useAudioDictation.mockReturnValue(state({ isSupported: false }));
    expect(renderToStaticMarkup(<VoiceDictationButton locale="en" onTranscript={vi.fn()} />)).toBe(
      '',
    );
  });

  it.each(['en', 'es'] as const)('renders the idle microphone button in %s', (locale) => {
    mocks.useAudioDictation.mockReturnValue(state());
    const html = renderToStaticMarkup(
      <VoiceDictationButton locale={locale} onTranscript={vi.fn()} />,
    );
    expect(html).toContain(`aria-label="${agentMessages[locale].chat.voice.startButton}"`);
    expect(html).toContain('data-variant="ghost"');
    expect(html).toContain('data-size="icon"');
    expect(html).not.toContain('role="timer"');
  });

  it('shows the timer and level ring while recording', () => {
    mocks.useAudioDictation.mockReturnValue(
      state({ status: 'recording', elapsedSeconds: 65, level: 0.5 }),
    );
    const html = renderToStaticMarkup(<VoiceDictationButton locale="en" onTranscript={vi.fn()} />);
    expect(html).toContain('01:05');
    expect(html).toContain('voice-level-ring');
    expect(html).toContain('scale(1.3)');
    expect(html).toContain(`aria-label="${agentMessages.en.chat.voice.stopButton}"`);
    expect(html).toContain('aria-pressed="true"');
  });

  it('reports active microphone capture so the composer can become read-only', () => {
    const onRecordingChange = vi.fn();
    mocks.useAudioDictation.mockReturnValue(state({ status: 'recording' }));
    renderToStaticMarkup(
      <VoiceDictationButton
        locale="en"
        onTranscript={vi.fn()}
        onRecordingChange={onRecordingChange}
      />,
    );
    expect(onRecordingChange).toHaveBeenCalledWith(true);
  });

  it('disables the button and spins while transcribing', () => {
    mocks.useAudioDictation.mockReturnValue(state({ status: 'transcribing' }));
    const html = renderToStaticMarkup(<VoiceDictationButton locale="en" onTranscript={vi.fn()} />);
    expect(html).toContain('disabled=""');
    expect(html).toContain('animate-spin');
    expect(html).toContain(`aria-label="${agentMessages.en.chat.voice.transcribing}"`);
  });

  it('predicts the engine from the connected providers and the chat selection', () => {
    mocks.useAudioDictation.mockReturnValue(state());
    const render = (props: Record<string, unknown>) =>
      renderToStaticMarkup(<VoiceDictationButton locale="en" onTranscript={vi.fn()} {...props} />);

    expect(render({})).toContain(agentMessages.en.chat.voice.engineLocal);
    expect(render({ connectedProviders: ['anthropic'] })).toContain(
      agentMessages.en.chat.voice.engineLocal,
    );
    expect(
      render({ connectedProviders: ['anthropic', 'google'], provider: 'anthropic' }),
    ).toContain('Dictation uses your Google key');
    expect(render({ connectedProviders: ['openai', 'google'], provider: 'google' })).toContain(
      'Dictation uses your Google key',
    );
  });

  it('shows the engine that actually transcribed in the active locale', () => {
    mocks.useAudioDictation.mockReturnValue(state({ engine: 'openai' }));
    expect(
      renderToStaticMarkup(<VoiceDictationButton locale="es" onTranscript={vi.fn()} />),
    ).toContain('Dictado con tu llave de OpenAI');
  });

  it.each(['en', 'es'] as const)('labels the live local engine in %s', (locale) => {
    mocks.useAudioDictation.mockReturnValue(state({ isLive: true }));
    expect(
      renderToStaticMarkup(<VoiceDictationButton locale={locale} onTranscript={vi.fn()} />),
    ).toContain(agentMessages[locale].chat.voice.engineLive);
  });

  it('forwards the chat selection to the dictation hook', () => {
    mocks.useAudioDictation.mockReturnValue(state());
    renderToStaticMarkup(
      <VoiceDictationButton locale="en" provider="openai" model="gpt-x" onTranscript={vi.fn()} />,
    );
    expect(mocks.useAudioDictation).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'openai', model: 'gpt-x' }),
    );
  });

  it.each(['en', 'es'] as const)(
    'shows a crossed-out aria-disabled microphone with the reason in %s',
    (locale) => {
      mocks.useAudioDictation.mockReturnValue(state());
      mocks.useMicrophoneAvailability.mockReturnValue({
        status: 'unavailable',
        reason: 'noMicrophone',
        markUnavailable: mocks.markUnavailable,
      });
      const { voice } = agentMessages[locale].chat;
      const html = renderToStaticMarkup(
        <VoiceDictationButton locale={locale} onTranscript={vi.fn()} />,
      );

      expect(html).toContain('aria-disabled="true"');
      expect(html).not.toContain(' disabled=""');
      expect(html).toContain(`aria-label="${voice.unavailableLabel}"`);
      expect(html).toContain('lucide-mic-off');
      expect(html).toContain('text-muted-foreground/60');
      expect(html).toContain(voice.unavailableReasons.noMicrophone);
      expect(html).not.toContain('onclick');
    },
  );

  it('shows the unsupported reason instead of hiding the button', () => {
    mocks.useAudioDictation.mockReturnValue(state({ isSupported: false }));
    mocks.useMicrophoneAvailability.mockReturnValue({
      status: 'unavailable',
      reason: 'unsupported',
      markUnavailable: mocks.markUnavailable,
    });
    expect(
      renderToStaticMarkup(<VoiceDictationButton locale="en" onTranscript={vi.fn()} />),
    ).toContain(agentMessages.en.chat.voice.unavailableReasons.unsupported);
  });

  it('marks the microphone unavailable when starting fails for a missing or blocked microphone', () => {
    for (const error of ['permissionDenied', 'noMicrophone', 'tooLong']) {
      mocks.markUnavailable.mockClear();
      mocks.useAudioDictation.mockReturnValue(state({ error }));
      renderToStaticMarkup(<VoiceDictationButton locale="en" onTranscript={vi.fn()} />);
      if (error === 'tooLong') {
        expect(mocks.markUnavailable).not.toHaveBeenCalled();
      } else {
        expect(mocks.markUnavailable).toHaveBeenCalledWith(error);
      }
    }
  });

  it('honors the disabled prop', () => {
    mocks.useAudioDictation.mockReturnValue(state());
    expect(
      renderToStaticMarkup(<VoiceDictationButton locale="en" disabled onTranscript={vi.fn()} />),
    ).toContain('disabled=""');
  });

  it('toasts the localized error and clears it', () => {
    const clearError = vi.fn();
    mocks.useAudioDictation.mockReturnValue(state({ error: 'permissionDenied', clearError }));
    renderToStaticMarkup(<VoiceDictationButton locale="es" onTranscript={vi.fn()} />);
    expect(mocks.toastError).toHaveBeenCalledWith(
      agentMessages.es.chat.voice.errors.permissionDenied,
    );
    expect(clearError).toHaveBeenCalled();
  });
});
