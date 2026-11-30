'use client';

import { useEffect, useState } from 'react';
import { listSavedProviderModelsAction } from '../../../actions/provider-keys';
import type { AgentProvider, ProviderModel } from '../../../gateway/contract';
import type { ProviderKeySummary } from '../../../keys/read-provider-keys';

// Models of every connected provider and whether any list is still loading.
export interface UseConnectedModelsResult {
  modelsByProvider: Partial<Record<AgentProvider, ProviderModel[]>>;
  isLoading: boolean;
}

/**
 * Loads the model list of every connected provider through the gateway at
 * once, so one picker can search and choose across providers. Until a list
 * arrives (or when it fails) the provider offers its saved default model.
 */
export function useConnectedModels(
  keys: ProviderKeySummary[],
  gatewayReady: boolean,
): UseConnectedModelsResult {
  const [loaded, setLoaded] = useState<Partial<Record<AgentProvider, ProviderModel[]>>>({});
  const [settled, setSettled] = useState<Partial<Record<AgentProvider, true>>>({});
  const providers = keys.map((item) => item.provider);
  const providersKey = providers.join(',');

  useEffect(() => {
    if (!gatewayReady) {
      return undefined;
    }
    let cancelled = false;
    providersKey
      .split(',')
      .filter(Boolean)
      .forEach((entry) => {
        const provider = entry as AgentProvider;
        listSavedProviderModelsAction({ provider })
          .then((result) => {
            if (cancelled) {
              return;
            }
            if (result.response === 'success' && result.data.models.length > 0) {
              setLoaded((previous) => ({ ...previous, [provider]: result.data.models }));
            }
            setSettled((previous) => ({ ...previous, [provider]: true }));
          })
          .catch(() => {
            if (!cancelled) {
              setSettled((previous) => ({ ...previous, [provider]: true }));
            }
          });
      });
    return () => {
      cancelled = true;
    };
  }, [providersKey, gatewayReady]);

  const modelsByProvider: Partial<Record<AgentProvider, ProviderModel[]>> = {};
  keys.forEach((item) => {
    modelsByProvider[item.provider] = loaded[item.provider] ?? [
      { id: item.defaultModel, name: item.defaultModelName },
    ];
  });

  return {
    modelsByProvider,
    isLoading: gatewayReady && providers.some((provider) => !settled[provider]),
  };
}
