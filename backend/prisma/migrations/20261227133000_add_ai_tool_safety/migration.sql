ALTER TABLE "Task"
ADD COLUMN "aiIdempotencyKey" TEXT;

CREATE UNIQUE INDEX "Task_aiIdempotencyKey_key"
ON "Task"("aiIdempotencyKey");

ALTER TABLE "Conversation"
ADD COLUMN "pendingTaskDeletionId" TEXT,
ADD COLUMN "pendingTaskDeletionExpiresAt" TIMESTAMPTZ(3);
