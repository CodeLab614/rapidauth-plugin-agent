'use client';

import { useEffect } from 'react';
import type * as React from 'react';
import { Loader2, Mic, MicOff, Square } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { Locale } from '@/lib/i18n/locale';
import { formatElapsed } from '../../chat/audio/format-elapsed';
import { pickTranscriptionKey } from '../../chat/audio/pick-transcription-key';
import type { AgentProvider } from '../../gateway/contract';
import { agentMessages } from '../../messages';
import { useAudioDictation } from './hooks/use-audio-dictation';
import { useMicrophoneAvailability } from './hooks/use-microphone-availability';

// Props accepted by the audio dictation button.
export interface VoiceDictationButtonProps {
  locale: Locale;
  disabled?: boolean;
  /** Provider selected in the chat; preferred for transcription when it can hear audio. */
  provider?: AgentProvider | '';
  /** Model selected in the chat. */
  model?: string;
  /** Providers with a saved key, used to predict which engine will transcribe. */
  connectedProviders?: AgentProvider[];
  onTranscript: (text: string) => void;
  /** Current draft and preview setter used by live dictation. */
  draft?: string;
  onLiveDraft?: (text: string | null) => void;
  /** Reports when microphone capture is active, including the fallback mode. */
  onRecordingChange?: (recording: boolean) => void;
}

/**
 * Renders the composer microphone control: records audio, shows a level ring
 * and timer while recording, and inserts the transcribed text through
 * onTranscript. Shows a crossed-out, aria-disabled microphone with the reason when audio cannot be recorded.
 */
export function VoiceDictationButton({
  locale,
  disabled = false,
  provider = '',
  model,
  connectedProviders = [],
  onTranscript,
  draft,
  onLiveDraft,
  onRecordingChange,
}: VoiceDictationButtonProps): React.JSX.Element | null {
  const { voice } = agentMessages[locale].chat;
  const dictation = useAudioDictation({
    locale,
    onTranscript,
    provider,
    model,
    draft,
    onLiveDraft,
  });
  const microphone = useMicrophoneAvailability();
  const { error, clearError } = dictation;
  const { markUnavailable } = microphone;

  useEffect(() => {
    onRecordingChange?.(dictation.status === 'recording');
  }, [dictation.status, onRecordingChange]);

  useEffect(() => {
    if (error) {
      toast.error(voice.errors[error]);
      if (error === 'permissionDenied' || error === 'noMicrophone') {
        markUnavailable(error);
      }
      clearError();
    }
  }, [error, clearError, markUnavailable, voice]);

  if (microphone.status === 'unavailable' && microphone.reason) {
    const reasonLabel = voice.unavailableReasons[microphone.reason];
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full text-muted-foreground/60 hover:bg-transparent hover:text-muted-foreground/60"
              aria-disabled="true"
              aria-label={voice.unavailableLabel}
              data-testid="voice-unavailable"
            >
              <MicOff aria-hidden="true" strokeWidth={1.5} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{reasonLabel}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  if (!dictation.isSupported) {
    return null;
  }

  // The engine that last transcribed wins; before that, predict it from the connected keys.
  const predicted = pickTranscriptionKey(
    connectedProviders.map((connected) => ({ provider: connected })),
    { provider },
  )?.key.provider;
  const engine = dictation.engine ?? predicted ?? 'local';
  let engineLabel = voice.engineLocal;
  if (dictation.isLive) {
    engineLabel = voice.engineLive;
  } else if (engine !== 'local') {
    engineLabel = voice.engineProvider.replace(
      '{provider}',
      agentMessages[locale].providers[engine],
    );
  }

  const isRecording = dictation.status === 'recording';
  const isTranscribing = dictation.status === 'transcribing';
  let label = voice.startButton;
  if (isRecording) {
    label = voice.stopButton;
  } else if (isTranscribing) {
    label = voice.transcribing;
  }

  let icon = <Mic aria-hidden="true" strokeWidth={1.5} />;
  if (isRecording) {
    icon = <Square aria-hidden="true" strokeWidth={1.5} />;
  } else if (isTranscribing) {
    icon = <Loader2 aria-hidden="true" strokeWidth={1.5} className="animate-spin" />;
  }

  return (
    <TooltipProvider>
      <div className="flex items-center gap-2">
        {isRecording ? (
          <span role="timer" aria-live="off" className="text-xs tabular-nums text-muted-foreground">
            {formatElapsed(dictation.elapsedSeconds)}
          </span>
        ) : null}
        <span className="relative inline-flex">
          {isRecording ? (
            <span
              aria-hidden="true"
              data-testid="voice-level-ring"
              className="pointer-events-none absolute inset-0 rounded-full bg-destructive/20 transition-transform duration-100"
              style={{ transform: `scale(${1 + dictation.level * 0.6})` }}
            />
          ) : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="relative rounded-full"
                aria-pressed={isRecording}
                aria-label={label}
                disabled={disabled || isTranscribing}
                onClick={dictation.toggle}
              >
                {icon}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{engineLabel}</TooltipContent>
          </Tooltip>
        </span>
      </div>
    </TooltipProvider>
  );
}
