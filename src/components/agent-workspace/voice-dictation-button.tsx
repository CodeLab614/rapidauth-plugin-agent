'use client';

import type * as React from 'react';
import { Mic, MicOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import { agentMessages } from '../../messages';

// Props accepted by the browser voice dictation toggle button.
export interface VoiceDictationButtonProps {
  locale: Locale;
  isSupported: boolean;
  isListening: boolean;
  disabled: boolean;
  onToggle: () => void;
}

/**
 * Renders the composer microphone control for starting and stopping browser
 * speech-to-text dictation, or a disabled indicator when unsupported.
 */
export function VoiceDictationButton({
  locale,
  isSupported,
  isListening,
  disabled,
  onToggle,
}: VoiceDictationButtonProps): React.JSX.Element {
  const { voice } = agentMessages[locale].chat;

  if (!isSupported) {
    return (
      <Button
        type="button"
        variant="piece"
        size="icon"
        disabled
        title={voice.unsupported}
        aria-label={voice.unsupported}
      >
        <Mic aria-hidden="true" className="size-4" />
      </Button>
    );
  }

  const label = isListening ? voice.stopButton : voice.startButton;

  return (
    <Button
      type="button"
      variant={isListening ? 'destructive' : 'piece'}
      size="icon"
      aria-pressed={isListening}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onToggle}
    >
      {isListening ? (
        <MicOff aria-hidden="true" className="size-4" />
      ) : (
        <Mic aria-hidden="true" className="size-4" />
      )}
    </Button>
  );
}
