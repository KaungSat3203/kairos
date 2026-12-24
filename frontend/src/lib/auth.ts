"use client";

export const DEFAULT_AI_ASSISTANT_NAME = "Kairos";

export type AssistantPersonality =
  "friendly" | "professional" | "calm" | "direct";
export type AssistantResponseStyle = "concise" | "balanced" | "detailed";
export type AssistantLanguage = "English" | "Burmese";
export type TimeFormat = "twelve_hour" | "twenty_four_hour";
export type DateFormat = "month_day_year" | "day_month_year" | "year_month_day";
export type WeekStart = "sunday" | "monday" | "saturday";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  aiName: string;
  timeZone: string;
  timeZoneConfigured: boolean;
  assistantPersonality: AssistantPersonality;
  assistantResponseStyle: AssistantResponseStyle;
  assistantLanguage: AssistantLanguage;
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  weekStartsOn: WeekStart;
  createdAt: string;
  updatedAt: string;
};

const TOKEN_KEY = "kairos_access_token";
const USER_KEY = "kairos_user";

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const value = window.localStorage.getItem(USER_KEY);
  if (!value) return null;

  try {
    const user = JSON.parse(value) as AuthUser;
    return {
      ...user,
      aiName:
        typeof user.aiName === "string" && user.aiName.trim()
          ? user.aiName
          : DEFAULT_AI_ASSISTANT_NAME,
      timeZone: typeof user.timeZone === "string" ? user.timeZone : "UTC",
      timeZoneConfigured: user.timeZoneConfigured !== false,
      assistantPersonality: user.assistantPersonality ?? "friendly",
      assistantResponseStyle: user.assistantResponseStyle ?? "balanced",
      assistantLanguage:
        user.assistantLanguage === "Burmese" ? "Burmese" : "English",
      timeFormat: user.timeFormat ?? "twelve_hour",
      dateFormat: user.dateFormat ?? "month_day_year",
      weekStartsOn: user.weekStartsOn ?? "sunday",
    };
  } catch {
    return null;
  }
}

export function storeAuth(accessToken: string, user: AuthUser): void {
  window.localStorage.setItem(TOKEN_KEY, accessToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function storeAccessToken(accessToken: string): void {
  window.localStorage.setItem(TOKEN_KEY, accessToken);
}

export function clearAuth(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}
