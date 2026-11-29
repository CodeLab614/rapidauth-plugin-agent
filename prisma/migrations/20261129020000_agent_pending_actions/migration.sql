BEGIN;

-- CreateTable
CREATE TABLE "agent_pending_action" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "toolCallId" TEXT NOT NULL,
    "actionName" TEXT NOT NULL,
    "inputJson" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_pending_action_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_pending_action_userId_status_expiresAt_idx" ON "agent_pending_action"("userId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "agent_pending_action_conversationId_createdAt_id_idx" ON "agent_pending_action"("conversationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "agent_pending_action_expiresAt_idx" ON "agent_pending_action"("expiresAt");

-- AddForeignKey
ALTER TABLE "agent_pending_action" ADD CONSTRAINT "agent_pending_action_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_pending_action" ADD CONSTRAINT "agent_pending_action_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "agent_conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
