import { generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computePublicKeyFingerprint } from '../gateway/crypto';
import { agentMessages } from '../messages';
import {
  deleteProviderKeyAction,
  listSavedProviderModelsAction,
  saveProviderKeyAction,
  testProviderKeyAction,
  updateProviderModelAction,
} from './provider-keys';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestLocale: vi.fn(),
  reportError: vi.fn(),
  readGatewayConfig: vi.fn(),
  testEncryptedKeyWithGateway: vi.fn(),
  findUser: vi.fn(),
  updateUser: vi.fn(),
  findUniqueKey: vi.fn(),
  countKeys: vi.fn(),
  updateManyKeys: vi.fn(),
  deleteManyKeys: vi.fn(),
  deleteManyTrials: vi.fn(),
  createTrial: vi.fn(),
  transaction: vi.fn(),
  txFindFirstTrial: vi.fn(),
  txUpdateManyTrials: vi.fn(),
  txUpsertKey: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/i18n/project-locale', () => ({ PROJECT_LOCALE: 'en' }));
vi.mock('@/lib/i18n/server', () => ({
  getRequestLocale: mocks.getRequestLocale,
}));
vi.mock('@/lib/report-error', () => ({ reportError: mocks.reportError }));
vi.mock('../gateway/config', () => ({
  readGatewayConfig: mocks.readGatewayConfig,
}));
vi.mock('../gateway/client', () => ({
  testEncryptedKeyWithGateway: mocks.testEncryptedKeyWithGateway,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUser, update: mocks.updateUser },
    agentProviderKey: {
      findUnique: mocks.findUniqueKey,
      count: mocks.countKeys,
      updateMany: mocks.updateManyKeys,
      deleteMany: mocks.deleteManyKeys,
    },
    agentKeyTrial: {
      deleteMany: mocks.deleteManyTrials,
      create: mocks.createTrial,
    },
    $transaction: mocks.transaction,
  },
}));

const { publicKey: rsaPublicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const keyFingerprint = computePublicKeyFingerprint(rsaPublicKey);

const configuredGateway = {
  configured: true as const,
  config: {
    baseUrl: 'https://gateway.example.com',
    token: 'gateway-bearer-token-1234',
    publicKeyPem: rsaPublicKey,
    keyFingerprint,
  },
};

const sampleModels = [
  { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5' },
  { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5' },
];

const errorResult = (message: string) => ({
  response: 'error',
  message,
  data: null,
});

describe('actions/provider-keys', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestLocale.mockResolvedValue('en');
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.findUser.mockResolvedValue({ status: 'active' });
    mocks.readGatewayConfig.mockReturnValue(configuredGateway);
    mocks.transaction.mockImplementation(
      (
        fn: (tx: {
          agentKeyTrial: {
            findFirst: typeof mocks.txFindFirstTrial;
            updateMany: typeof mocks.txUpdateManyTrials;
          };
          agentProviderKey: { upsert: typeof mocks.txUpsertKey };
        }) => Promise<unknown>,
      ) =>
        fn({
          agentKeyTrial: {
            findFirst: mocks.txFindFirstTrial,
            updateMany: mocks.txUpdateManyTrials,
          },
          agentProviderKey: { upsert: mocks.txUpsertKey },
        }),
    );
  });

  describe('testProviderKeyAction', () => {
    it('encrypts, verifies with gateway, cleans expired trials, and stores a trial without returning secrets', async () => {
      const expiresAt = new Date('2026-11-29T05:30:00.000Z');
      mocks.testEncryptedKeyWithGateway.mockResolvedValue({
        ok: true,
        models: sampleModels,
      });
      mocks.deleteManyTrials.mockResolvedValue({ count: 1 });
      mocks.createTrial.mockResolvedValue({ id: 'trial-1', expiresAt });

      const result = await testProviderKeyAction({
        provider: 'anthropic',
        apiKey: 'sk-ant-secret-9999',
      });

      expect(result).toEqual({
        response: 'success',
        message: agentMessages.en.success.keyTested,
        data: {
          trialId: 'trial-1',
          provider: 'anthropic',
          last4: '9999',
          models: sampleModels,
          expiresAt: expiresAt.toISOString(),
        },
      });
      expect(result.data).not.toHaveProperty('apiKey');
      expect(result.data).not.toHaveProperty('encryptedKey');
      const sentCiphertext = mocks.testEncryptedKeyWithGateway.mock.calls[0][1].encryptedKey;
      expect(sentCiphertext).not.toContain('sk-ant-secret-9999');
      expect(mocks.deleteManyTrials).toHaveBeenCalledWith({
        where: { userId: 'user-1', expiresAt: { lte: expect.any(Date) } },
      });
      expect(mocks.createTrial).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          provider: 'anthropic',
          encryptedKey: sentCiphertext,
          last4: '9999',
          keyFingerprint,
          modelsJson: JSON.stringify(sampleModels),
          expiresAt: expect.any(Date),
        }),
        select: { id: true, expiresAt: true },
      });
    });

    it('rejects auth, validation, config, gateway, empty-model, and unexpected errors', async () => {
      const { errors } = agentMessages.en;
      const validInput = { provider: 'openai', apiKey: 'sk-1234' };

      mocks.getSession.mockResolvedValueOnce(null);
      await expect(testProviderKeyAction(validInput)).resolves.toEqual(errorResult(errors.session));

      mocks.findUser.mockResolvedValueOnce({ status: 'inactive' });
      await expect(testProviderKeyAction(validInput)).resolves.toEqual(
        errorResult(errors.inactive),
      );

      await expect(testProviderKeyAction({ provider: 'openai', apiKey: '   ' })).resolves.toEqual(
        errorResult(errors.invalid),
      );

      mocks.readGatewayConfig.mockReturnValueOnce({
        configured: false,
        reason: 'missing',
        missing: ['AGENT_GATEWAY_URL'],
      });
      await expect(testProviderKeyAction(validInput)).resolves.toEqual(
        errorResult(errors.gatewayNotConfigured),
      );

      mocks.testEncryptedKeyWithGateway.mockResolvedValueOnce({
        ok: false,
        code: 'INVALID_KEY',
      });
      await expect(testProviderKeyAction(validInput)).resolves.toEqual(
        errorResult(errors.invalidKey),
      );

      mocks.testEncryptedKeyWithGateway.mockResolvedValueOnce({
        ok: true,
        models: [],
      });
      await expect(testProviderKeyAction(validInput)).resolves.toEqual(
        errorResult(errors.noModels),
      );

      const dbError = new Error('db down');
      mocks.getRequestLocale.mockRejectedValueOnce(dbError);
      await expect(testProviderKeyAction(validInput)).resolves.toEqual(
        errorResult(errors.unexpected),
      );
      expect(mocks.reportError).toHaveBeenCalledWith(dbError, {
        area: 'agent.keys.test',
      });
    });
  });

  describe('saveProviderKeyAction', () => {
    const validTrial = {
      id: 'trial-1',
      provider: 'anthropic',
      encryptedKey: 'base64-ciphertext',
      last4: '9999',
      keyFingerprint,
      modelsJson: JSON.stringify(sampleModels),
    };

    it('consumes the trial atomically and upserts the provider key returning a safe summary', async () => {
      const updatedAt = new Date('2026-11-29T05:00:00.000Z');
      mocks.txFindFirstTrial.mockResolvedValue(validTrial);
      mocks.txUpdateManyTrials.mockResolvedValue({ count: 1 });
      mocks.txUpsertKey.mockResolvedValue({
        id: 'key-1',
        provider: 'anthropic',
        last4: '9999',
        keyFingerprint,
        defaultModel: 'claude-sonnet-4-5',
        defaultModelName: 'Claude Sonnet 4.5',
        updatedAt,
      });

      const result = await saveProviderKeyAction({
        trialId: 'trial-1',
        modelId: 'claude-sonnet-4-5',
      });

      expect(result).toEqual({
        response: 'success',
        message: agentMessages.en.success.keySaved,
        data: {
          id: 'key-1',
          provider: 'anthropic',
          last4: '9999',
          defaultModel: 'claude-sonnet-4-5',
          defaultModelName: 'Claude Sonnet 4.5',
          keyMismatch: false,
          updatedAt: updatedAt.toISOString(),
        },
      });
      expect(result.data).not.toHaveProperty('encryptedKey');
      expect(mocks.txUpdateManyTrials).toHaveBeenCalledWith({
        where: { id: 'trial-1', userId: 'user-1', consumedAt: null },
        data: { consumedAt: expect.any(Date) },
      });
      expect(mocks.txUpsertKey).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_provider: { userId: 'user-1', provider: 'anthropic' },
          },
        }),
      );
    });

    it('rejects auth, invalid input, missing/corrupt/raced trials, unverified models, and unexpected errors', async () => {
      const { errors } = agentMessages.en;

      mocks.getSession.mockResolvedValueOnce(null);
      await expect(saveProviderKeyAction({ trialId: 't1', modelId: 'm1' })).resolves.toEqual(
        errorResult(errors.session),
      );

      await expect(saveProviderKeyAction({ trialId: '', modelId: 'm1' })).resolves.toEqual(
        errorResult(errors.invalid),
      );

      mocks.txFindFirstTrial.mockResolvedValueOnce(null);
      await expect(saveProviderKeyAction({ trialId: 't1', modelId: 'm1' })).resolves.toEqual(
        errorResult(errors.trialExpired),
      );

      mocks.txFindFirstTrial.mockResolvedValueOnce({
        ...validTrial,
        modelsJson: '{bad json',
      });
      await expect(saveProviderKeyAction({ trialId: 't1', modelId: 'm1' })).resolves.toEqual(
        errorResult(errors.trialExpired),
      );

      mocks.txFindFirstTrial.mockResolvedValueOnce({
        ...validTrial,
        modelsJson: JSON.stringify([{ invalid: true }]),
      });
      await expect(saveProviderKeyAction({ trialId: 't1', modelId: 'm1' })).resolves.toEqual(
        errorResult(errors.trialExpired),
      );

      mocks.txFindFirstTrial.mockResolvedValueOnce({
        ...validTrial,
        provider: 'unknown',
      });
      await expect(
        saveProviderKeyAction({ trialId: 't1', modelId: 'claude-sonnet-4-5' }),
      ).resolves.toEqual(errorResult(errors.trialExpired));

      mocks.txFindFirstTrial.mockResolvedValueOnce(validTrial);
      await expect(
        saveProviderKeyAction({ trialId: 'trial-1', modelId: 'not-in-list' }),
      ).resolves.toEqual(errorResult(errors.invalidModel));

      mocks.txFindFirstTrial.mockResolvedValueOnce(validTrial);
      mocks.txUpdateManyTrials.mockResolvedValueOnce({ count: 0 });
      await expect(
        saveProviderKeyAction({
          trialId: 'trial-1',
          modelId: 'claude-sonnet-4-5',
        }),
      ).resolves.toEqual(errorResult(errors.trialExpired));
      expect(mocks.txUpsertKey).not.toHaveBeenCalled();

      const txError = new Error('tx failure');
      mocks.transaction.mockRejectedValueOnce(txError);
      await expect(
        saveProviderKeyAction({
          trialId: 'trial-1',
          modelId: 'claude-sonnet-4-5',
        }),
      ).resolves.toEqual(errorResult(errors.unexpected));
      expect(mocks.reportError).toHaveBeenCalledWith(txError, {
        area: 'agent.keys.save',
      });
    });
  });

  describe('listSavedProviderModelsAction', () => {
    it('loads models for a saved provider key server-side without returning ciphertext', async () => {
      mocks.getRequestLocale.mockResolvedValue('es');
      mocks.findUniqueKey.mockResolvedValue({
        encryptedKey: 'stored-ciphertext',
      });
      mocks.testEncryptedKeyWithGateway.mockResolvedValue({
        ok: true,
        models: sampleModels,
      });

      const result = await listSavedProviderModelsAction({
        provider: 'anthropic',
      });

      expect(result).toEqual({
        response: 'success',
        message: agentMessages.es.success.modelsLoaded,
        data: { provider: 'anthropic', models: sampleModels },
      });
      expect(result.data).not.toHaveProperty('encryptedKey');
      expect(mocks.testEncryptedKeyWithGateway).toHaveBeenCalledWith(configuredGateway.config, {
        provider: 'anthropic',
        encryptedKey: 'stored-ciphertext',
      });
    });

    it('handles auth, validation, gateway config, missing key, gateway errors, empty models, and unexpected errors', async () => {
      const { errors } = agentMessages.en;

      mocks.getSession.mockResolvedValueOnce(null);
      await expect(listSavedProviderModelsAction({ provider: 'openai' })).resolves.toEqual(
        errorResult(errors.session),
      );

      await expect(listSavedProviderModelsAction({ provider: 'bad' })).resolves.toEqual(
        errorResult(errors.invalid),
      );

      mocks.readGatewayConfig.mockReturnValueOnce({
        configured: false,
        reason: 'missing',
        missing: ['AGENT_GATEWAY_TOKEN'],
      });
      await expect(listSavedProviderModelsAction({ provider: 'openai' })).resolves.toEqual(
        errorResult(errors.gatewayNotConfigured),
      );

      mocks.findUniqueKey.mockResolvedValueOnce(null);
      await expect(listSavedProviderModelsAction({ provider: 'openai' })).resolves.toEqual(
        errorResult(errors.notFound),
      );

      mocks.findUniqueKey.mockResolvedValueOnce({ encryptedKey: 'stored' });
      mocks.testEncryptedKeyWithGateway.mockResolvedValueOnce({
        ok: false,
        code: 'DECRYPT_FAILED',
      });
      await expect(listSavedProviderModelsAction({ provider: 'openai' })).resolves.toEqual(
        errorResult(errors.decryptFailed),
      );

      mocks.findUniqueKey.mockResolvedValueOnce({ encryptedKey: 'stored' });
      mocks.testEncryptedKeyWithGateway.mockResolvedValueOnce({
        ok: true,
        models: [],
      });
      await expect(listSavedProviderModelsAction({ provider: 'openai' })).resolves.toEqual(
        errorResult(errors.noModels),
      );

      const unexpected = new Error('boom');
      mocks.findUniqueKey.mockRejectedValueOnce(unexpected);
      await expect(listSavedProviderModelsAction({ provider: 'openai' })).resolves.toEqual(
        errorResult(errors.unexpected),
      );
      expect(mocks.reportError).toHaveBeenCalledWith(unexpected, {
        area: 'agent.keys.list-models',
      });
    });
  });

  describe('updateProviderModelAction', () => {
    it('updates the default model for an owned key and handles errors', async () => {
      const { errors } = agentMessages.en;
      const validInput = {
        provider: 'google',
        modelId: 'gemini-2.5-pro',
        modelName: 'Gemini 2.5 Pro',
      };

      mocks.updateManyKeys.mockResolvedValueOnce({ count: 1 });
      await expect(updateProviderModelAction(validInput)).resolves.toEqual({
        response: 'success',
        message: agentMessages.en.success.modelUpdated,
        data: {
          provider: 'google',
          defaultModel: 'gemini-2.5-pro',
          defaultModelName: 'Gemini 2.5 Pro',
        },
      });

      mocks.getSession.mockResolvedValueOnce(null);
      await expect(updateProviderModelAction(validInput)).resolves.toEqual(
        errorResult(errors.session),
      );

      await expect(
        updateProviderModelAction({
          provider: 'google',
          modelId: '',
          modelName: 'M',
        }),
      ).resolves.toEqual(errorResult(errors.invalid));

      mocks.updateManyKeys.mockResolvedValueOnce({ count: 0 });
      await expect(updateProviderModelAction(validInput)).resolves.toEqual(
        errorResult(errors.notFound),
      );

      const dbError = new Error('update failed');
      mocks.updateManyKeys.mockRejectedValueOnce(dbError);
      await expect(updateProviderModelAction(validInput)).resolves.toEqual(
        errorResult(errors.unexpected),
      );
      expect(mocks.reportError).toHaveBeenCalledWith(dbError, {
        area: 'agent.keys.update-model',
      });
    });
  });

  describe('deleteProviderKeyAction', () => {
    it('deletes an owned key and handles auth, validation, missing, and unexpected errors', async () => {
      const { errors } = agentMessages.en;

      mocks.deleteManyKeys.mockResolvedValueOnce({ count: 1 });
      mocks.countKeys.mockResolvedValueOnce(0);
      mocks.updateUser.mockResolvedValueOnce({
        id: 'user-1',
        dashboardView: 'dashboard',
      });
      await expect(deleteProviderKeyAction({ provider: 'openrouter' })).resolves.toEqual({
        response: 'success',
        message: agentMessages.en.success.keyDeleted,
        data: { provider: 'openrouter' },
      });
      expect(mocks.deleteManyKeys).toHaveBeenCalledWith({
        where: { userId: 'user-1', provider: 'openrouter' },
      });
      expect(mocks.updateUser).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { dashboardView: 'dashboard' },
      });

      mocks.updateUser.mockClear();
      mocks.deleteManyKeys.mockResolvedValueOnce({ count: 1 });
      mocks.countKeys.mockResolvedValueOnce(1);
      await expect(deleteProviderKeyAction({ provider: 'anthropic' })).resolves.toEqual({
        response: 'success',
        message: agentMessages.en.success.keyDeleted,
        data: { provider: 'anthropic' },
      });
      expect(mocks.updateUser).not.toHaveBeenCalled();

      mocks.getSession.mockResolvedValueOnce(null);
      await expect(deleteProviderKeyAction({ provider: 'openrouter' })).resolves.toEqual(
        errorResult(errors.session),
      );

      await expect(deleteProviderKeyAction({ provider: 'invalid' })).resolves.toEqual(
        errorResult(errors.invalid),
      );

      mocks.deleteManyKeys.mockResolvedValueOnce({ count: 0 });
      await expect(deleteProviderKeyAction({ provider: 'openrouter' })).resolves.toEqual(
        errorResult(errors.notFound),
      );

      const dbError = new Error('delete failed');
      mocks.deleteManyKeys.mockRejectedValueOnce(dbError);
      await expect(deleteProviderKeyAction({ provider: 'openrouter' })).resolves.toEqual(
        errorResult(errors.unexpected),
      );
      expect(mocks.reportError).toHaveBeenCalledWith(dbError, {
        area: 'agent.keys.delete',
      });
    });
  });
});
