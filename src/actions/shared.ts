import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import type { GatewayKeyTestErrorCode } from '../gateway/client';
import { agentProviderSchema, plaintextApiKeySchema } from '../gateway/contract';
import type { AgentProvider, ProviderModel } from '../gateway/contract';
import type { AgentMessages } from '../messages';

// Maximum length accepted for trial IDs, model IDs, and model display names.
const MAX_IDENTIFIER_LENGTH = 200;

// Uniform result shape returned by all server actions in this plugin.
export type ActionResult<TData> =
  | { response: 'success'; message: string; data: TData }
  | { response: 'error'; message: string; data: null };

// Result of checking that the request belongs to an active authenticated user.
export type ActiveUserCheckResult = { ok: true; userId: string } | { ok: false; message: string };

// Safe payload returned after testing a plaintext provider API key with the gateway.
export interface TestedProviderKeyData {
  trialId: string;
  provider: AgentProvider;
  last4: string;
  models: ProviderModel[];
  expiresAt: string;
}

// Safe payload returned after listing available models for a saved provider key.
export interface SavedProviderModelsData {
  provider: AgentProvider;
  models: ProviderModel[];
}

// Safe payload returned after updating the default model of a saved provider key.
export interface UpdatedProviderModelData {
  provider: AgentProvider;
  defaultModel: string;
  defaultModelName: string;
}

// Safe payload returned after deleting a saved provider key.
export interface DeletedProviderKeyData {
  provider: AgentProvider;
}

// Zod schema for testing a plaintext provider API key.
export const testProviderKeyInputSchema = z
  .object({
    provider: agentProviderSchema,
    apiKey: plaintextApiKeySchema,
  })
  .strict();

// Zod schema for saving a previously verified key trial with a chosen default model.
export const saveProviderKeyInputSchema = z
  .object({
    trialId: z.string().trim().min(1).max(MAX_IDENTIFIER_LENGTH),
    modelId: z.string().trim().min(1).max(MAX_IDENTIFIER_LENGTH),
  })
  .strict();

// Zod schema for actions targeting a single provider owned by the current user.
export const providerOnlyInputSchema = z
  .object({
    provider: agentProviderSchema,
  })
  .strict();

// Zod schema for updating the default model of an existing saved provider key.
export const updateProviderModelInputSchema = z
  .object({
    provider: agentProviderSchema,
    modelId: z.string().trim().min(1).max(MAX_IDENTIFIER_LENGTH),
    modelName: z.string().trim().min(1).max(MAX_IDENTIFIER_LENGTH),
  })
  .strict();

/** Creates a typed error result for a server action. */
export function actionFailure<TData = never>(message: string): ActionResult<TData> {
  return { response: 'error', message, data: null };
}

/** Creates a typed success result for a server action. */
export function actionSuccess<TData>(message: string, data: TData): ActionResult<TData> {
  return { response: 'success', message, data };
}

/**
 * Verifies that the current request has a valid session and an active user
 * account before executing any provider key operation.
 */
export async function requireActiveUser(messages: AgentMessages): Promise<ActiveUserCheckResult> {
  const session = await getSession();
  if (!session?.user?.id) {
    return { ok: false, message: messages.errors.session };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { status: true },
  });
  if (user?.status !== 'active') {
    return { ok: false, message: messages.errors.inactive };
  }

  return { ok: true, userId: session.user.id };
}

// Maps closed gateway key-test error codes to keys in the localized errors catalog.
const GATEWAY_ERROR_MESSAGE_KEY: Record<GatewayKeyTestErrorCode, keyof AgentMessages['errors']> = {
  INVALID_REQUEST: 'invalid',
  UNAUTHORIZED: 'unauthorized',
  DECRYPT_FAILED: 'decryptFailed',
  INVALID_KEY: 'invalidKey',
  PROVIDER_UNAVAILABLE: 'providerUnavailable',
  GATEWAY_UNREACHABLE: 'gatewayUnreachable',
  AUDIO_TOO_LONG: 'invalid',
  TRANSCRIPTION_UNAVAILABLE: 'providerUnavailable',
  DICTATION_SESSION_NOT_FOUND: 'notFound',
};

/**
 * Maps a closed gateway key-test error code to a safe localized user message.
 */
export function mapGatewayKeyTestError(
  code: GatewayKeyTestErrorCode,
  messages: AgentMessages,
): string {
  return messages.errors[GATEWAY_ERROR_MESSAGE_KEY[code]];
}
