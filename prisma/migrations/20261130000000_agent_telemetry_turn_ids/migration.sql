BEGIN;

-- Add nullable trace identifiers so older messages and pending actions remain valid.
ALTER TABLE "agent_message" ADD COLUMN "telemetryTurnId" TEXT;
ALTER TABLE "agent_pending_action" ADD COLUMN "telemetryTurnId" TEXT;

COMMIT;
