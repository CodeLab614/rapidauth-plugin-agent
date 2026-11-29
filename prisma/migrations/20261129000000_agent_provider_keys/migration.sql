BEGIN;

-- CreateTable
CREATE TABLE "agent_provider_key" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "keyFingerprint" TEXT NOT NULL,
    "defaultModel" TEXT NOT NULL,
    "defaultModelName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_provider_key_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_key_trial" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "keyFingerprint" TEXT NOT NULL,
    "modelsJson" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_key_trial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "agent_provider_key_userId_provider_key" ON "agent_provider_key"("userId", "provider");

-- CreateIndex
CREATE INDEX "agent_provider_key_userId_updatedAt_id_idx" ON "agent_provider_key"("userId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "agent_key_trial_userId_expiresAt_idx" ON "agent_key_trial"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "agent_key_trial_expiresAt_idx" ON "agent_key_trial"("expiresAt");

-- AddForeignKey
ALTER TABLE "agent_provider_key" ADD CONSTRAINT "agent_provider_key_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_key_trial" ADD CONSTRAINT "agent_key_trial_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
