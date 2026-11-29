'use server';

import { z } from 'zod';
import { PROJECT_LOCALE } from '@/lib/i18n/project-locale';
import { getRequestLocale } from '@/lib/i18n/server';
import { prisma } from '@/lib/prisma';
import { reportError } from '@/lib/report-error';
import { testEncryptedKeyWithGateway } from '../gateway/client';
import { readGatewayConfig } from '../gateway/config';
import { agentProviderSchema, KEY_TRIAL_TTL_MS, providerModelSchema } from '../gateway/contract';
import type { ProviderModel } from '../gateway/contract';
import { encryptProviderApiKey } from '../gateway/crypto';
import type { ProviderKeySummary } from '../keys/read-provider-keys';
import { agentMessages } from '../messages';
import {
  actionFailure,
  actionSuccess,
  mapGatewayKeyTestError,
  providerOnlyInputSchema,
  requireActiveUser,
  saveProviderKeyInputSchema,
  testProviderKeyInputSchema,
  updateProviderModelInputSchema,
} from './shared';
import type {
  ActionResult,
  DeletedProviderKeyData,
  SavedProviderModelsData,
  TestedProviderKeyData,
  UpdatedProviderModelData,
} from './shared';

// Schema validating the JSON array of models persisted on an AgentKeyTrial row.
const storedTrialModelsSchema = z.array(providerModelSchema);

/**
 * Safely parses and validates the serialized model list stored on a key trial.
 */
function parseStoredTrialModels(modelsJson: string): ProviderModel[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(modelsJson);
  } catch {
    return null;
  }

  const parsed = storedTrialModelsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Encrypts a plaintext provider API key with the gateway public key, verifies it
 * through the gateway, and stores a short-lived trial for model selection.
 */
export async function testProviderKeyAction(
  input: unknown,
): Promise<ActionResult<TestedProviderKeyData>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = testProviderKeyInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const gatewayConfig = readGatewayConfig();
    if (!gatewayConfig.configured) {
      return actionFailure(messages.errors.gatewayNotConfigured);
    }

    const encrypted = encryptProviderApiKey(gatewayConfig.config.publicKeyPem, parsed.data.apiKey);
    const result = await testEncryptedKeyWithGateway(gatewayConfig.config, {
      provider: parsed.data.provider,
      encryptedKey: encrypted.encryptedKey,
    });

    if (!result.ok) {
      return actionFailure(mapGatewayKeyTestError(result.code, messages));
    }
    if (result.models.length === 0) {
      return actionFailure(messages.errors.noModels);
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + KEY_TRIAL_TTL_MS);

    await prisma.agentKeyTrial.deleteMany({
      where: {
        userId: authCheck.userId,
        expiresAt: { lte: now },
      },
    });

    const trial = await prisma.agentKeyTrial.create({
      data: {
        userId: authCheck.userId,
        provider: parsed.data.provider,
        encryptedKey: encrypted.encryptedKey,
        last4: encrypted.last4,
        keyFingerprint: encrypted.keyFingerprint,
        modelsJson: JSON.stringify(result.models),
        expiresAt,
      },
      select: {
        id: true,
        expiresAt: true,
      },
    });

    return actionSuccess(messages.success.keyTested, {
      trialId: trial.id,
      provider: parsed.data.provider,
      last4: encrypted.last4,
      models: result.models,
      expiresAt: trial.expiresAt.toISOString(),
    });
  } catch (error) {
    reportError(error, { area: 'agent.keys.test' });
    return actionFailure(messages.errors.unexpected);
  }
}

/**
 * Atomically consumes a verified key trial and saves the encrypted provider key
 * together with the selected default model for the current user.
 */
export async function saveProviderKeyAction(
  input: unknown,
): Promise<ActionResult<ProviderKeySummary>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = saveProviderKeyInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const gatewayConfig = readGatewayConfig();
    const now = new Date();

    return await prisma.$transaction(async (transaction) => {
      const trial = await transaction.agentKeyTrial.findFirst({
        where: {
          id: parsed.data.trialId,
          userId: authCheck.userId,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        select: {
          id: true,
          provider: true,
          encryptedKey: true,
          last4: true,
          keyFingerprint: true,
          modelsJson: true,
        },
      });
      if (!trial) {
        return actionFailure(messages.errors.trialExpired);
      }

      const providerParsed = agentProviderSchema.safeParse(trial.provider);
      const verifiedModels = parseStoredTrialModels(trial.modelsJson);
      if (!providerParsed.success || !verifiedModels) {
        return actionFailure(messages.errors.trialExpired);
      }

      const chosen = verifiedModels.find((model) => model.id === parsed.data.modelId);
      if (!chosen) {
        return actionFailure(messages.errors.invalidModel);
      }

      const consumed = await transaction.agentKeyTrial.updateMany({
        where: {
          id: trial.id,
          userId: authCheck.userId,
          consumedAt: null,
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        return actionFailure(messages.errors.trialExpired);
      }

      const saved = await transaction.agentProviderKey.upsert({
        where: {
          userId_provider: {
            userId: authCheck.userId,
            provider: providerParsed.data,
          },
        },
        create: {
          userId: authCheck.userId,
          provider: providerParsed.data,
          encryptedKey: trial.encryptedKey,
          last4: trial.last4,
          keyFingerprint: trial.keyFingerprint,
          defaultModel: chosen.id,
          defaultModelName: chosen.name,
        },
        update: {
          encryptedKey: trial.encryptedKey,
          last4: trial.last4,
          keyFingerprint: trial.keyFingerprint,
          defaultModel: chosen.id,
          defaultModelName: chosen.name,
        },
        select: {
          id: true,
          provider: true,
          last4: true,
          keyFingerprint: true,
          defaultModel: true,
          defaultModelName: true,
          updatedAt: true,
        },
      });

      const keyMismatch =
        gatewayConfig.configured && saved.keyFingerprint !== gatewayConfig.config.keyFingerprint;

      return actionSuccess(messages.success.keySaved, {
        id: saved.id,
        provider: providerParsed.data,
        last4: saved.last4,
        defaultModel: saved.defaultModel,
        defaultModelName: saved.defaultModelName,
        keyMismatch,
        updatedAt: saved.updatedAt.toISOString(),
      });
    });
  } catch (error) {
    reportError(error, { area: 'agent.keys.save' });
    return actionFailure(messages.errors.unexpected);
  }
}

/**
 * Fetches available models for one of the authenticated user's saved provider
 * keys by forwarding its stored ciphertext to the gateway server-side.
 */
export async function listSavedProviderModelsAction(
  input: unknown,
): Promise<ActionResult<SavedProviderModelsData>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = providerOnlyInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const gatewayConfig = readGatewayConfig();
    if (!gatewayConfig.configured) {
      return actionFailure(messages.errors.gatewayNotConfigured);
    }

    const saved = await prisma.agentProviderKey.findUnique({
      where: {
        userId_provider: {
          userId: authCheck.userId,
          provider: parsed.data.provider,
        },
      },
      select: { encryptedKey: true },
    });
    if (!saved) {
      return actionFailure(messages.errors.notFound);
    }

    const result = await testEncryptedKeyWithGateway(gatewayConfig.config, {
      provider: parsed.data.provider,
      encryptedKey: saved.encryptedKey,
    });
    if (!result.ok) {
      return actionFailure(mapGatewayKeyTestError(result.code, messages));
    }
    if (result.models.length === 0) {
      return actionFailure(messages.errors.noModels);
    }

    return actionSuccess(messages.success.modelsLoaded, {
      provider: parsed.data.provider,
      models: result.models,
    });
  } catch (error) {
    reportError(error, { area: 'agent.keys.list-models' });
    return actionFailure(messages.errors.unexpected);
  }
}

/**
 * Updates the saved default model for a provider key owned by the current user.
 */
export async function updateProviderModelAction(
  input: unknown,
): Promise<ActionResult<UpdatedProviderModelData>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = updateProviderModelInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const updated = await prisma.agentProviderKey.updateMany({
      where: {
        userId: authCheck.userId,
        provider: parsed.data.provider,
      },
      data: {
        defaultModel: parsed.data.modelId,
        defaultModelName: parsed.data.modelName,
      },
    });
    if (updated.count !== 1) {
      return actionFailure(messages.errors.notFound);
    }

    return actionSuccess(messages.success.modelUpdated, {
      provider: parsed.data.provider,
      defaultModel: parsed.data.modelId,
      defaultModelName: parsed.data.modelName,
    });
  } catch (error) {
    reportError(error, { area: 'agent.keys.update-model' });
    return actionFailure(messages.errors.unexpected);
  }
}

/**
 * Removes a saved provider key owned by the authenticated user.
 */
export async function deleteProviderKeyAction(
  input: unknown,
): Promise<ActionResult<DeletedProviderKeyData>> {
  let messages = agentMessages[PROJECT_LOCALE];

  try {
    messages = agentMessages[await getRequestLocale()];
    const authCheck = await requireActiveUser(messages);
    if (!authCheck.ok) {
      return actionFailure(authCheck.message);
    }

    const parsed = providerOnlyInputSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(messages.errors.invalid);
    }

    const deleted = await prisma.agentProviderKey.deleteMany({
      where: {
        userId: authCheck.userId,
        provider: parsed.data.provider,
      },
    });
    if (deleted.count !== 1) {
      return actionFailure(messages.errors.notFound);
    }

    const remainingKeys = await prisma.agentProviderKey.count({
      where: { userId: authCheck.userId },
    });
    if (remainingKeys === 0) {
      await prisma.user.update({
        where: { id: authCheck.userId },
        data: { dashboardView: 'dashboard' },
      });
    }

    return actionSuccess(messages.success.keyDeleted, {
      provider: parsed.data.provider,
    });
  } catch (error) {
    reportError(error, { area: 'agent.keys.delete' });
    return actionFailure(messages.errors.unexpected);
  }
}
