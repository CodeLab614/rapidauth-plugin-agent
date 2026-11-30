'use client';

import type * as React from 'react';
import { useId, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Locale } from '@/lib/i18n/locale';
import { saveProviderKeyAction, testProviderKeyAction } from '../actions/provider-keys';
import { AGENT_PROVIDERS, agentProviderSchema } from '../gateway/contract';
import type { AgentProvider } from '../gateway/contract';
import { agentMessages } from '../messages';

// Shared RapidAuth panel-height select trigger matching InputGroup size="panel" (42 px, bg-piece, no border).
const PANEL_SELECT_TRIGGER_CLASS =
  'h-[42px] w-full rounded-xl border-0 bg-piece px-3 text-sm shadow-none focus-visible:ring-2 focus-visible:ring-[var(--data-violet)]/45';

// Props accepted by the one-step provider key connection panel.
export interface ConnectProviderKeyPanelProps {
  locale: Locale;
  gatewayReady: boolean;
  onSaved: () => void;
}

/**
 * Verifies a provider API key with the gateway and persists it immediately in one
 * step. Model and reasoning effort are selected directly inside the chat workspace.
 */
export function ConnectProviderKeyPanel({
  locale,
  gatewayReady,
  onSaved,
}: ConnectProviderKeyPanelProps): React.JSX.Element {
  const copy = agentMessages[locale];
  const providerId = useId();
  const apiKeyId = useId();
  const hintId = useId();

  const [provider, setProvider] = useState<AgentProvider>('anthropic');
  const [apiKey, setApiKey] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleProviderChange = (nextValue: string) => {
    const parsed = agentProviderSchema.safeParse(nextValue);
    if (parsed.success) {
      setProvider(parsed.data);
      setErrorMessage(null);
    }
  };

  const handleConnectSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!gatewayReady || isConnecting) {
      return;
    }

    setErrorMessage(null);
    setIsConnecting(true);
    try {
      const testResult = await testProviderKeyAction({ provider, apiKey });
      if (testResult.response === 'error') {
        setErrorMessage(testResult.message);
        return;
      }

      const defaultModelId = testResult.data.models[0]?.id;
      if (!defaultModelId) {
        setErrorMessage(copy.errors.noModels);
        return;
      }

      const saveResult = await saveProviderKeyAction({
        trialId: testResult.data.trialId,
        modelId: defaultModelId,
      });
      if (saveResult.response === 'error') {
        setErrorMessage(saveResult.message);
        return;
      }

      // Clear plaintext immediately once verified and persisted.
      setApiKey('');
      setRevealed(false);
      toast.success(saveResult.message);
      onSaved();
    } catch {
      setErrorMessage(copy.errors.unexpected);
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <Panel className="flex flex-col gap-4">
      <PanelHeading title={copy.connect.title} description={copy.connect.description} />

      <form onSubmit={handleConnectSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-[7px]">
            <Label htmlFor={providerId} className="text-[13px] font-normal text-muted-foreground">
              {copy.connect.providerLabel}
            </Label>
            <Select
              value={provider}
              onValueChange={handleProviderChange}
              disabled={!gatewayReady || isConnecting}
            >
              <SelectTrigger id={providerId} className={PANEL_SELECT_TRIGGER_CLASS}>
                <SelectValue placeholder={copy.connect.providerPlaceholder} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {AGENT_PROVIDERS.map((item) => (
                    <SelectItem key={item} value={item}>
                      {copy.providers[item]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-[7px]">
            <Label htmlFor={apiKeyId} className="text-[13px] font-normal text-muted-foreground">
              {copy.connect.apiKeyLabel}
            </Label>
            <InputGroup size="panel">
              <InputGroupAddon>
                <KeyRound strokeWidth={1.5} aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                id={apiKeyId}
                name="apiKey"
                type={revealed ? 'text' : 'password'}
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  setErrorMessage(null);
                }}
                placeholder={copy.connect.apiKeyPlaceholder}
                autoComplete="off"
                spellCheck={false}
                disabled={!gatewayReady || isConnecting}
                aria-describedby={hintId}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label={revealed ? copy.connect.hideKey : copy.connect.showKey}
                  aria-pressed={revealed}
                  disabled={!gatewayReady || isConnecting}
                  onClick={() => setRevealed((current) => !current)}
                >
                  {revealed ? (
                    <EyeOff strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Eye strokeWidth={1.5} aria-hidden="true" />
                  )}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <p id={hintId} className="text-xs text-muted-foreground">
              {copy.connect.apiKeyHint}
            </p>
          </div>
        </div>

        {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

        <div className="flex items-center justify-end gap-2.5">
          <Button
            type="submit"
            size="lg"
            disabled={!gatewayReady || isConnecting || apiKey.trim().length === 0}
          >
            {isConnecting ? (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <KeyRound aria-hidden="true" strokeWidth={1.5} className="size-4" />
            )}
            {isConnecting ? copy.connect.testingButton : copy.connect.testButton}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
