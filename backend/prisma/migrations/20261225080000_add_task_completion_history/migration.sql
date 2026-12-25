ALTER TABLE "Task"
ADD COLUMN "completedAt" TIMESTAMPTZ(3);

UPDATE "Task"
SET "completedAt" = "updatedAt"
WHERE "completed" = true;

CREATE INDEX "Task_userId_completed_completedAt_idx"
ON "Task"("userId", "completed", "completedAt");

ALTER TYPE "EventStatus" ADD VALUE 'completed';
ALTER TYPE "EventStatus" ADD VALUE 'missed';
