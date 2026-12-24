ALTER TABLE "Message" ADD COLUMN "clientMessageId" TEXT;

CREATE UNIQUE INDEX "Message_clientMessageId_role_key"
ON "Message"("clientMessageId", "role");
