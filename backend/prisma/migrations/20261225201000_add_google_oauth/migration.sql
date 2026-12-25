ALTER TABLE "User"
ALTER COLUMN "passwordHash" DROP NOT NULL;

CREATE TABLE "OAuthIdentity" (
    "provider" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthIdentity_pkey" PRIMARY KEY ("provider", "subject"),
    CONSTRAINT "OAuthIdentity_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id")
      ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "OAuthIdentity_userId_provider_key"
ON "OAuthIdentity"("userId", "provider");

CREATE INDEX "OAuthIdentity_userId_idx"
ON "OAuthIdentity"("userId");
