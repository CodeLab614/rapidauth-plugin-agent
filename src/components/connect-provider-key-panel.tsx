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
import type { TestedProviderKeyData } from '../actions/shared';
import { AGENT_PROVIDERS, agentProviderSchema } from '../gateway/contract';
import type { AgentProvider } from '../gateway/contract';
import { agentMessages } from '../messages';

// Shared RapidAuth panel-height select trigger matching InputGroup size="panel" (42 px, bg-piece, no border).
const PANEL_SELECT_TRIGGER_CLASS =
  'h-[42px] w-full rounded-xl border-0 bg-piece px-3 text-sm shadow-none focus-visible:ring-2 focus-visible:ring-[var(--data-violet)]/45';

// Props accepted by the two-step provider key connection panel.
export interface ConnectProviderKeyPanelProps {
  locale: Locale;
  gatewayReady: boolean;
  onSaved: () => void;
}

/**
 * Guides the user through testing a provider API key with the gateway and
 * selecting a verified default model before persisting the encrypted key.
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
  const modelId = useId();

  const [provider, setProvider] = useState<AgentProvider>('anthropic');
  const [apiKey, setApiKey] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedTrial, setVerifiedTrial] = useState<TestedProviderKeyData | null>(null);
  const [selectedModelId, setSelectedModelId] = useState('');

  const handleProviderChange = (nextValue: string) => {
    const parsed = agentProviderSchema.safeParse(nextValue);
    if (parsed.success) {
      setProvider(parsed.data);
      setErrorMessage(null);
    }
  };

  const handleTestSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!gatewayReady || isTesting) {
      return;
    }

    setErrorMessage(null);
    setIsTesting(true);
    try {
      const result = await testProviderKeyAction({ provider, apiKey });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      // Clear plaintext immediately once the server has verified and stored the trial.
      setApiKey('');
      setRevealed(false);
      setVerifiedTrial(result.data);
      setSelectedModelId(result.data.models[0]?.id ?? '');
    } catch {
      setErrorMessage(copy.errors.unexpected);
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!verifiedTrial || !selectedModelId || isSaving) {
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    try {
      const result = await saveProviderKeyAction({
        trialId: verifiedTrial.trialId,
        modelId: selectedModelId,
      });
      if (result.response === 'error') {
        setErrorMessage(result.message);
        return;
      }

      setVerifiedTrial(null);
      setSelectedModelId('');
      toast.success(result.message);
      onSaved();
    } catch {
      setErrorMessage(copy.errors.unexpected);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setVerifiedTrial(null);
    setSelectedModelId('');
    setErrorMessage(null);
  };

  const verifiedDescription = verifiedTrial
    ? copy.connect.verifiedDescription
        .replace('{masked}', `${copy.saved.maskedPrefix}${verifiedTrial.last4}`)
        .replace('{provider}', copy.providers[verifiedTrial.provider])
    : '';

  return (
    <Panel className="flex flex-col gap-4">
      <PanelHeading title={copy.connect.title} description={copy.connect.description} />

      {verifiedTrial === null ? (
        <form onSubmit={handleTestSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-[7px]">
              <Label htmlFor={providerId} className="text-[13px] font-normal text-muted-foreground">
                {copy.connect.providerLabel}
              </Label>
              <Select
                value={provider}
                onValueChange={handleProviderChange}
                disabled={!gatewayReady || isTesting}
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
                  disabled={!gatewayReady || isTesting}
                  aria-describedby={hintId}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={revealed ? copy.connect.hideKey : copy.connect.showKey}
                    aria-pressed={revealed}
                    disabled={!gatewayReady || isTesting}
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
              disabled={!gatewayReady || isTesting || apiKey.trim().length === 0}
            >
              {isTesting ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <KeyRound aria-hidden="true" strokeWidth={1.5} className="size-4" />
              )}
              {isTesting ? copy.connect.testingButton : copy.connect.testButton}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <StatusNotice
            tone="success"
            layout="stacked"
            title={copy.connect.verifiedTitle}
            description={verifiedDescription}
          />

          <form onSubmit={handleSaveSubmit} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-[7px]">
              <Label htmlFor={modelId} className="text-[13px] font-normal text-muted-foreground">
                {copy.connect.modelLabel}
              </Label>
              <Select
                value={selectedModelId}
                onValueChange={setSelectedModelId}
                disabled={isSaving}
              >
                <SelectTrigger id={modelId} className={PANEL_SELECT_TRIGGER_CLASS}>
                  <SelectValue placeholder={copy.connect.modelPlaceholder} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {verifiedTrial.models.map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        {model.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="piece"
                size="lg"
                disabled={isSaving}
                onClick={handleCancel}
              >
                {copy.connect.cancelButton}
              </Button>
              <Button type="submit" size="lg" disabled={isSaving || selectedModelId.length === 0}>
                {isSaving ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
                {isSaving ? copy.connect.savingButton : copy.connect.saveButton}
              </Button>
            </div>
          </form>
        </div>
      )}
    </Panel>
  );
}
