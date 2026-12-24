CREATE TYPE "AssistantPersonality" AS ENUM ('friendly', 'professional', 'calm', 'direct');
CREATE TYPE "AssistantResponseStyle" AS ENUM ('concise', 'balanced', 'detailed');
CREATE TYPE "AssistantTimeFormat" AS ENUM ('twelve_hour', 'twenty_four_hour');
CREATE TYPE "AssistantDateFormat" AS ENUM ('month_day_year', 'day_month_year', 'year_month_day');
CREATE TYPE "AssistantWeekStart" AS ENUM ('sunday', 'monday', 'saturday');

ALTER TABLE "User"
ADD COLUMN "assistantPersonality" "AssistantPersonality" NOT NULL DEFAULT 'friendly',
ADD COLUMN "assistantResponseStyle" "AssistantResponseStyle" NOT NULL DEFAULT 'balanced',
ADD COLUMN "assistantLanguage" TEXT NOT NULL DEFAULT 'English',
ADD COLUMN "timeFormat" "AssistantTimeFormat" NOT NULL DEFAULT 'twelve_hour',
ADD COLUMN "dateFormat" "AssistantDateFormat" NOT NULL DEFAULT 'month_day_year',
ADD COLUMN "weekStartsOn" "AssistantWeekStart" NOT NULL DEFAULT 'sunday';
