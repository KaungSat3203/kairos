export const ASSISTANT_PERSONALITIES = [
  'friendly',
  'professional',
  'calm',
  'direct',
] as const;
export type AssistantPersonality = (typeof ASSISTANT_PERSONALITIES)[number];

export const ASSISTANT_RESPONSE_STYLES = [
  'concise',
  'balanced',
  'detailed',
] as const;
export type AssistantResponseStyle = (typeof ASSISTANT_RESPONSE_STYLES)[number];

export const ASSISTANT_LANGUAGES = ['English', 'Burmese'] as const;
export type AssistantLanguage = (typeof ASSISTANT_LANGUAGES)[number];

export const TIME_FORMATS = ['twelve_hour', 'twenty_four_hour'] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];

export const DATE_FORMATS = [
  'month_day_year',
  'day_month_year',
  'year_month_day',
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export const WEEK_STARTS = ['sunday', 'monday', 'saturday'] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];
