import { prisma } from '@/lib/prisma';
import { checkGatewayHealth } from '../gateway/client';
import { readGatewayConfig } from '../gateway/config';
import { agentProviderSchema } from '../gateway/contract';
import type { AgentProvider } from '../gateway/contract';

// Maximum number of saved provider keys fetched per user (one per supported provider).
const MAX_SAVED_PROVIDER_KEYS = 10;

// Safe public summary of a saved provider key; never includes ciphertext.
export interface ProviderKeySummary {
  id: string;
  provider: AgentProvider;
  last4: string;
  defaultModel: string;
  defaultModelName: string;
  keyMismatch: boolean;
  updatedAt: string;
}

// High-level availability status of the configured agent gateway.
export type GatewayConnectionStatus =
  'ready' | 'not_configured' | 'invalid_config' | 'unreachable' | 'key_mismatch';

// Server-loaded state rendered by the AI Agent provider keys dashboard page.
export interface AgentKeysPageState {
  gatewayStatus: GatewayConnectionStatus;
  missingVariables: string[];
  gatewayVersion: string | null;
  keys: ProviderKeySummary[];
}

// Optional environment and fetch overrides for reading gateway and key state.
export interface ReadAgentKeysPageStateOptions {
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
}

// Database projection returned by Prisma when reading a user's saved provider keys.
interface SavedProviderKeyRow {
  id: string;
  provider: string;
  last4: string;
  keyFingerprint: string;
  defaultModel: string;
  defaultModelName: string;
  updatedAt: Date;
}

/**
 * Projects validated database rows into safe summaries and marks keys whose
 * encryption fingerprint no longer matches the active gateway configuration.
 */
function mapProviderKeyRows(
  rows: SavedProviderKeyRow[],
  gatewayStatus: GatewayConnectionStatus,
  activeKeyFingerprint: string | null,
): ProviderKeySummary[] {
  const summaries: ProviderKeySummary[] = [];

  for (const row of rows) {
    const parsedProvider = agentProviderSchema.safeParse(row.provider);
    if (parsedProvider.success) {
      const fingerprintMismatch =
        activeKeyFingerprint !== null && row.keyFingerprint !== activeKeyFingerprint;

      summaries.push({
        id: row.id,
        provider: parsedProvider.data,
        last4: row.last4,
        defaultModel: row.defaultModel,
        defaultModelName: row.defaultModelName,
        keyMismatch: gatewayStatus === 'key_mismatch' || fingerprintMismatch,
        updatedAt: row.updatedAt.toISOString(),
      });
    }
  }

  return summaries;
}

/**
 * Loads the gateway connection status and the authenticated user's saved provider
 * key summaries without ever selecting or returning encrypted key ciphertexts.
 */
export async function readAgentKeysPageState(
  userId: string,
  options?: ReadAgentKeysPageStateOptions,
): Promise<AgentKeysPageState> {
  const gatewayConfig = readGatewayConfig(options?.env);
  const keysQuery = prisma.agentProviderKey.findMany({
    where: { userId },
    select: {
      id: true,
      provider: true,
      last4: true,
      keyFingerprint: true,
      defaultModel: true,
      defaultModelName: true,
      updatedAt: true,
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: MAX_SAVED_PROVIDER_KEYS,
  });

  if (!gatewayConfig.configured) {
    const rows = await keysQuery;
    const gatewayStatus: GatewayConnectionStatus =
      gatewayConfig.reason === 'missing' ? 'not_configured' : 'invalid_config';

    return {
      gatewayStatus,
      missingVariables: [...gatewayConfig.missing],
      gatewayVersion: null,
      keys: mapProviderKeyRows(rows, gatewayStatus, null),
    };
  }

  const [rows, health] = await Promise.all([
    keysQuery,
    checkGatewayHealth(gatewayConfig.config, { fetchFn: options?.fetchFn }),
  ]);

  let gatewayStatus: GatewayConnectionStatus;
  let gatewayVersion: string | null = null;

  if (health.status === 'ok') {
    gatewayStatus = 'ready';
    gatewayVersion = health.version;
  } else if (health.status === 'key_mismatch') {
    gatewayStatus = 'key_mismatch';
    gatewayVersion = health.version;
  } else {
    gatewayStatus = 'unreachable';
  }

  return {
    gatewayStatus,
    missingVariables: [],
    gatewayVersion,
    keys: mapProviderKeyRows(rows, gatewayStatus, gatewayConfig.config.keyFingerprint),
  };
}
