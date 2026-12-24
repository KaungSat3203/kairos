ALTER TABLE "User"
ADD COLUMN "timeZoneConfigured" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "User"
ALTER COLUMN "timeZoneConfigured" SET DEFAULT false;
