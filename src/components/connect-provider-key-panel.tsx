'use client';

import type * as React from 'react';
import { useId, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Panel } from '@/components/panel';
import { PanelHeading } from '@/components/panel-heading';
import { StatusNotice } from '@/components/status-notice';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
            <div className="flex flex-col gap-2">
              <Label htmlFor={providerId}>{copy.connect.providerLabel}</Label>
              <Select
                value={provider}
                onValueChange={handleProviderChange}
                disabled={!gatewayReady || isTesting}
              >
                <SelectTrigger id={providerId} className="w-full bg-piece">
                  <SelectValue placeholder={copy.connect.providerPlaceholder} />
                </SelectTrigger>
                <SelectContent>
                  {AGENT_PROVIDERS.map((item) => (
                    <SelectItem key={item} value={item}>
                      {copy.providers[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor={apiKeyId}>{copy.connect.apiKeyLabel}</Label>
              <Input
                id={apiKeyId}
                name="apiKey"
                type="password"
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
                className="bg-piece"
              />
              <p id={hintId} className="text-xs text-muted-foreground">
                {copy.connect.apiKeyHint}
              </p>
            </div>
          </div>

          {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

          <div className="flex items-center gap-2">
            <Button
              type="submit"
              disabled={!gatewayReady || isTesting || apiKey.trim().length === 0}
            >
              {isTesting ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <KeyRound aria-hidden="true" className="size-4" />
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
            <div className="flex flex-col gap-2">
              <Label htmlFor={modelId}>{copy.connect.modelLabel}</Label>
              <Select
                value={selectedModelId}
                onValueChange={setSelectedModelId}
                disabled={isSaving}
              >
                <SelectTrigger id={modelId} className="w-full bg-piece">
                  <SelectValue placeholder={copy.connect.modelPlaceholder} />
                </SelectTrigger>
                <SelectContent>
                  {verifiedTrial.models.map((model) => (
                    <SelectItem key={model.id} value={model.id}>
                      {model.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {errorMessage ? <StatusNotice tone="error" title={errorMessage} /> : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={isSaving || selectedModelId.length === 0}>
                {isSaving ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
                {isSaving ? copy.connect.savingButton : copy.connect.saveButton}
              </Button>
              <Button type="button" variant="piece" disabled={isSaving} onClick={handleCancel}>
                {copy.connect.cancelButton}
              </Button>
            </div>
          </form>
        </div>
      )}
    </Panel>
  );
}
