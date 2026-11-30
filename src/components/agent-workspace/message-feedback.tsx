'use client';

import { useState } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { Locale } from '@/lib/i18n/locale';
import { rateAssistantMessageAction } from '../../actions/message-feedback';
import { agentMessages } from '../../messages';

// Props used to send feedback for one persisted assistant response.
export interface MessageFeedbackProps {
  locale: Locale;
  messageId: string;
}

/** Renders compact thumbs controls and an optional comment popover per answer. */
export function MessageFeedback({ locale, messageId }: MessageFeedbackProps): React.JSX.Element {
  const { chat, errors } = agentMessages[locale];
  const [selected, setSelected] = useState<1 | -1 | null>(null);
  const [comment, setComment] = useState('');
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (value: 1 | -1) => {
    if (isSubmitting || selected !== null) {
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const trimmedComment = comment.trim().slice(0, 500);
      const result = await rateAssistantMessageAction({
        messageId,
        value,
        ...(value === -1 && trimmedComment ? { comment: trimmedComment } : {}),
      });
      if (result.response === 'error') {
        setError(result.message || errors.telemetryUnavailable);
        return;
      }
      setSelected(value);
      setOpen(false);
    } catch {
      setError(errors.unexpected);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="group"
      className="flex flex-col items-start gap-1"
      aria-label={chat.feedbackGroupLabel}
    >
      <div className="flex items-center gap-1">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={chat.feedbackPositive}
                aria-pressed={selected === 1}
                disabled={isSubmitting || selected !== null}
                className={selected === 1 ? 'text-success' : 'text-muted-foreground'}
                onClick={async () => {
                  await submit(1);
                }}
              >
                <ThumbsUp aria-hidden="true" strokeWidth={1.5} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{chat.feedbackPositive}</TooltipContent>
          </Tooltip>
        </TooltipProvider>

        <Popover open={open} onOpenChange={setOpen}>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={chat.feedbackNegative}
                    aria-pressed={selected === -1}
                    disabled={isSubmitting || selected !== null}
                    className={selected === -1 ? 'text-destructive' : 'text-muted-foreground'}
                    onClick={() => setOpen(true)}
                  >
                    <ThumbsDown aria-hidden="true" strokeWidth={1.5} />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>{chat.feedbackNegative}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <PopoverContent align="start" className="border-0 bg-sidebar shadow-none ring-0">
            <form
              className="flex flex-col gap-2.5"
              onSubmit={async (event) => {
                event.preventDefault();
                await submit(-1);
              }}
            >
              <Textarea
                autoFocus
                aria-label={chat.feedbackCommentLabel}
                placeholder={chat.feedbackCommentPlaceholder}
                maxLength={500}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
              />
              <Button type="submit" size="sm" disabled={isSubmitting || selected !== null}>
                {isSubmitting ? chat.feedbackSendingButton : chat.feedbackSendButton}
              </Button>
            </form>
          </PopoverContent>
        </Popover>
      </div>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
