'use client';

import type * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { PanelHeading } from '@/components/panel-heading';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/lib/i18n/locale';
import type { SensitiveOutputItem } from '../../chat/action-tools';
import { agentMessages } from '../../messages';

// Duration in milliseconds to keep the "Copied" confirmation label active.
const COPIED_FEEDBACK_MS = 2000;

// Props accepted by the temporary browser-only sensitive output banner.
export interface SensitiveOutputBannerProps {
  locale: Locale;
  items: SensitiveOutputItem[];
  onDismiss: () => void;
}

/**
 * Displays temporary browser-only sensitive outputs (such as generated passwords)
 * using RapidAuth's PanelHeading, StatusBadge, and layered piece surfaces with
 * one-click copy and dismiss controls. Values exist only in React state and are
 * never persisted or sent back to the AI provider.
 */
export function SensitiveOutputBanner({
  locale,
  items,
  onDismiss,
}: SensitiveOutputBannerProps): React.JSX.Element | null {
  const { chat } = agentMessages[locale];
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current);
      }
    },
    [],
  );

  if (items.length === 0) {
    return null;
  }

  const handleCopy = async (itemId: string, value: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(value);
        setCopiedId(itemId);
        if (resetTimerRef.current !== null) {
          clearTimeout(resetTimerRef.current);
        }
        resetTimerRef.current = setTimeout(() => {
          setCopiedId(null);
          resetTimerRef.current = null;
        }, COPIED_FEEDBACK_MS);
      }
    } catch {
      // Ignore clipboard failures in restricted browser contexts.
    }
  };

  return (
    <section
      aria-label={chat.sensitiveOutputTitle}
      className="flex w-full flex-col gap-3 rounded-[18px] bg-piece p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <PanelHeading
          title={chat.sensitiveOutputTitle}
          description={chat.sensitiveOutputDescription}
        >
          <StatusBadge tone="warning" variant="pill" label={chat.sensitiveOutputTitle} />
        </PanelHeading>

        <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
          <X aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
          {chat.dismissButton}
        </Button>
      </div>

      <ul className="flex flex-col gap-2">
        {items.map((item) => {
          const itemId = `${item.key}:${item.value}`;
          const isCopied = copiedId === itemId;

          return (
            <li
              key={itemId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sidebar px-3.5 py-2.5"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[11px] font-medium text-muted-foreground">{item.key}</span>
                <code className="font-mono text-xs break-all text-foreground select-all">
                  {item.value}
                </code>
              </div>

              <Button
                type="button"
                variant="piece"
                size="sm"
                onClick={() => {
                  void handleCopy(itemId, item.value);
                }}
              >
                {isCopied ? (
                  <Check aria-hidden="true" strokeWidth={1.5} className="size-3.5 text-data-teal" />
                ) : (
                  <Copy aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
                )}
                {isCopied ? chat.copiedButton : chat.copyButton}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
