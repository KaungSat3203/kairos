UPDATE "User"
SET "assistantLanguage" = 'English'
WHERE "assistantLanguage" NOT IN ('English', 'Burmese');

ALTER TABLE "User"
ADD CONSTRAINT "User_assistantLanguage_check"
CHECK ("assistantLanguage" IN ('English', 'Burmese'));
