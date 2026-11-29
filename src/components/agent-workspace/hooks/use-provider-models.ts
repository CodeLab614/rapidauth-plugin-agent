'use client';

import { useEffect, useState } from 'react';
import { listSavedProviderModelsAction } from '../../../actions/provider-keys';
import type { AgentProvider, ProviderModel } from '../../../gateway/contract';
import type { ProviderKeySummary } from '../../../keys/read-provider-keys';

// Return value exposed by the useProviderModels hook.
export interface UseProviderModelsResult {
  models: ProviderModel[];
  isLoading: boolean;
}

/**
 * Loads available models for the currently selected connected provider through
 * the gateway, caching responses per provider and falling back to the saved
 * default model while loading or when the gateway is unavailable.
 */
export function useProviderModels(
  provider: AgentProvider | '',
  keys: ProviderKeySummary[],
  gatewayReady: boolean,
): UseProviderModelsResult {
  const [cache, setCache] = useState<Partial<Record<AgentProvider, ProviderModel[]>>>({});
  const [failed, setFailed] = useState<Partial<Record<AgentProvider, boolean>>>({});

  const cachedModels = provider ? cache[provider] : undefined;
  const hasFailed = provider ? Boolean(failed[provider]) : false;

  useEffect(() => {
    if (!provider || !gatewayReady || cachedModels !== undefined || hasFailed) {
      return undefined;
    }

    let cancelled = false;

    void listSavedProviderModelsAction({ provider })
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (result.response === 'success' && result.data.models.length > 0) {
          setCache((previous) => ({ ...previous, [provider]: result.data.models }));
        } else {
          setFailed((previous) => ({ ...previous, [provider]: true }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed((previous) => ({ ...previous, [provider]: true }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [provider, gatewayReady, cachedModels, hasFailed]);

  if (!provider) {
    return { models: [], isLoading: false };
  }

  if (cachedModels && cachedModels.length > 0) {
    return { models: cachedModels, isLoading: false };
  }

  const savedKey = keys.find((item) => item.provider === provider);
  const fallbackModels: ProviderModel[] = savedKey
    ? [{ id: savedKey.defaultModel, name: savedKey.defaultModelName }]
    : [];

  return {
    models: fallbackModels,
    isLoading: gatewayReady && !hasFailed,
  };
}
