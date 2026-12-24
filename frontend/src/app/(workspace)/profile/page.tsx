"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import {
  clearAuth,
  DEFAULT_AI_ASSISTANT_NAME,
  getAccessToken,
  storeAuth,
  type AssistantLanguage,
  type AssistantPersonality,
  type AssistantResponseStyle,
  type AuthUser,
  type DateFormat,
  type TimeFormat,
  type WeekStart,
} from "@/lib/auth";
import { useWorkspaceLayout } from "@/components/workspace-layout";
import {
  ProfileSkeleton,
  useDelayedLoading,
} from "@/components/loading-skeletons";
import { detectBrowserTimezone } from "@/lib/time-zone";

type SettingsSection = "personal" | "assistant" | "regional" | "security";
type SettingsDraft = {
  name: string;
  aiName: string;
  timeZone: string;
  assistantPersonality: AssistantPersonality;
  assistantResponseStyle: AssistantResponseStyle;
  assistantLanguage: AssistantLanguage;
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  weekStartsOn: WeekStart;
};

const fieldClassName =
  "mt-2 w-full border-0 border-b border-border bg-transparent px-0 py-3 text-sm text-foreground outline-none transition focus:border-brand-azure focus:ring-0";
const buttonClassName =
  "px-1 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-not-allowed disabled:opacity-50";

const sections: { id: SettingsSection; label: string }[] = [
  { id: "personal", label: "Personal information" },
  { id: "assistant", label: "AI assistant" },
  { id: "regional", label: "Regional preferences" },
  { id: "security", label: "Security" },
];

const personalityOptions: {
  id: AssistantPersonality;
  label: string;
}[] = [
  { id: "friendly", label: "Friendly" },
  { id: "professional", label: "Professional" },
  { id: "calm", label: "Calm" },
  { id: "direct", label: "Direct" },
];

const responseOptions: { id: AssistantResponseStyle; label: string }[] = [
  { id: "concise", label: "Concise" },
  { id: "balanced", label: "Balanced" },
  { id: "detailed", label: "Detailed" },
];

const languageOptions: AssistantLanguage[] = ["English", "Burmese"];

function draftFromUser(user: AuthUser): SettingsDraft {
  return {
    name: user.name,
    aiName: user.aiName || DEFAULT_AI_ASSISTANT_NAME,
    timeZone: user.timeZone || "UTC",
    assistantPersonality: user.assistantPersonality,
    assistantResponseStyle: user.assistantResponseStyle,
    assistantLanguage: user.assistantLanguage,
    timeFormat: user.timeFormat,
    dateFormat: user.dateFormat,
    weekStartsOn: user.weekStartsOn,
  };
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, setUser, sidebarCollapsed } = useWorkspaceLayout();
  const [section, setSection] = useState<SettingsSection>("personal");
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [detectedTimezone, setDetectedTimezone] = useState<string | null>(null);
  const showSettingsSkeleton = useDelayedLoading(!user || !draft);

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace("/login");
    }
  }, [router]);

  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => setDetectedTimezone(detectBrowserTimezone()),
      0,
    );
    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (!user) return;
    if (draft) return;
    const timeoutId = window.setTimeout(() => {
      const currentDraft = draftFromUser(user);
      if (!user.timeZoneConfigured && detectedTimezone) {
        currentDraft.timeZone = detectedTimezone;
      }
      setDraft(currentDraft);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [user, detectedTimezone, draft]);

  useEffect(() => {
    if (!saved) return;
    const timeoutId = window.setTimeout(() => setSaved(false), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [saved]);

  function updateDraft<Key extends keyof SettingsDraft>(
    key: Key,
    value: SettingsDraft[Key],
  ) {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
    setError("");
    setSaved(false);
  }

  function sectionChanged(selected: SettingsSection) {
    setSection(selected);
    setError("");
    setSaved(false);
  }

  function cancelChanges() {
    if (!user) return;
    const resetDraft = draftFromUser(user);
    if (!user.timeZoneConfigured && detectedTimezone) {
      resetDraft.timeZone = detectedTimezone;
    }
    setDraft(resetDraft);
    setError("");
    setSaved(false);
  }

  function sectionHasChanges() {
    if (!user || !draft) return false;
    if (section === "personal") return draft.name.trim() !== user.name;
    if (section === "assistant") {
      return (
        draft.aiName.trim() !== (user.aiName || DEFAULT_AI_ASSISTANT_NAME) ||
        draft.assistantPersonality !== user.assistantPersonality ||
        draft.assistantResponseStyle !== user.assistantResponseStyle ||
        draft.assistantLanguage !== user.assistantLanguage
      );
    }
    if (section === "regional") {
      return (
        !user.timeZoneConfigured ||
        draft.timeZone !== user.timeZone ||
        draft.timeFormat !== user.timeFormat ||
        draft.dateFormat !== user.dateFormat ||
        draft.weekStartsOn !== user.weekStartsOn
      );
    }
    return false;
  }

  async function saveSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !draft) return;

    const profilePatch =
      section === "personal"
        ? { name: draft.name.trim() }
        : section === "assistant"
          ? {
              ...(draft.aiName.trim() !== user.aiName
                ? { aiName: draft.aiName.trim() }
                : {}),
              ...(draft.assistantPersonality !== user.assistantPersonality
                ? { assistantPersonality: draft.assistantPersonality }
                : {}),
              ...(draft.assistantResponseStyle !== user.assistantResponseStyle
                ? { assistantResponseStyle: draft.assistantResponseStyle }
                : {}),
              ...(draft.assistantLanguage !== user.assistantLanguage
                ? { assistantLanguage: draft.assistantLanguage }
                : {}),
            }
          : {
              ...(!user.timeZoneConfigured || draft.timeZone !== user.timeZone
                ? { timeZone: draft.timeZone.trim() }
                : {}),
              ...(draft.timeFormat !== user.timeFormat
                ? { timeFormat: draft.timeFormat }
                : {}),
              ...(draft.dateFormat !== user.dateFormat
                ? { dateFormat: draft.dateFormat }
                : {}),
              ...(draft.weekStartsOn !== user.weekStartsOn
                ? { weekStartsOn: draft.weekStartsOn }
                : {}),
            };

    setSaving(true);
    setError("");
    setSaved(false);
    const optimisticUser: AuthUser = {
      ...user,
      ...profilePatch,
      ...(section === "regional" && "timeZone" in profilePatch
        ? { timeZoneConfigured: true }
        : {}),
    };
    setUser(optimisticUser);
    try {
      const updatedUser = await apiRequest<AuthUser>("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify(profilePatch),
      });
      const currentAccessToken = getAccessToken();
      if (!currentAccessToken) {
        clearAuth();
        router.replace("/login");
        return;
      }
      storeAuth(currentAccessToken, updatedUser);
      setUser(updatedUser);
      setDraft(draftFromUser(updatedUser));
      setSaved(true);
    } catch (requestError) {
      const currentAccessToken = getAccessToken();
      if (currentAccessToken) storeAuth(currentAccessToken, user);
      setUser(user);
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not save your settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    setLogoutError("");
    try {
      await apiRequest<null>("/auth/logout", { method: "POST" });
      clearAuth();
      router.replace("/login");
    } catch (requestError) {
      setLogoutError(
        requestError instanceof Error
          ? requestError.message
          : "Could not log out. Please try again.",
      );
    }
  }

  if (!user || !draft) {
    return (
      <main
        aria-busy="true"
        className="min-h-screen bg-background text-foreground"
      >
        {showSettingsSkeleton ? <ProfileSkeleton /> : null}
      </main>
    );
  }

  const selectedSection = sections.find((item) => item.id === section);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="w-full px-7 py-12 sm:px-12 sm:py-16 xl:px-16 [--settings-gutter:1.75rem] sm:[--settings-gutter:3rem] xl:[--settings-gutter:4rem]">
        <h1 className="text-3xl font-semibold tracking-tight lg:hidden">
          Settings
        </h1>

        <div className="mt-12 grid gap-12 lg:mt-[5.25rem] lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-20">
          <aside
            className="lg:fixed lg:top-16 lg:z-10 lg:col-start-1 lg:row-start-1"
            style={{
              left: `calc(${sidebarCollapsed ? "4rem" : "16rem"} + var(--settings-gutter))`,
            }}
          >
            <h1 className="mb-12 hidden text-3xl font-semibold tracking-tight lg:block">
              Settings
            </h1>
            <nav aria-label="Settings sections" className="hidden lg:block">
              <div className="space-y-2 border-l border-border pl-5">
                {sections.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={section === item.id ? "page" : undefined}
                    onClick={() => sectionChanged(item.id)}
                    className={`relative block w-full py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure ${
                      section === item.id
                        ? "font-medium text-foreground before:absolute before:-left-[21px] before:top-0 before:h-full before:w-px before:bg-brand-azure"
                        : "text-secondary hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </nav>

            <label className="block lg:hidden">
              <span className="sr-only">Settings section</span>
              <select
                aria-label="Settings section"
                value={section}
                onChange={(event) =>
                  sectionChanged(event.target.value as SettingsSection)
                }
                className={`${fieldClassName} mt-0`}
              >
                {sections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </aside>

          <section
            aria-labelledby="section-heading"
            className="min-w-0 lg:col-start-2 lg:row-start-1"
          >
            <h2
              id="section-heading"
              className="mb-8 text-xl font-semibold tracking-tight"
            >
              {selectedSection?.label}
            </h2>

            {section === "security" ? (
              <div className="border-t border-border pt-6">
                {logoutError && (
                  <p role="alert" className="mb-4 text-sm text-danger">
                    {logoutError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void logout()}
                  className={`${buttonClassName} text-danger hover:underline`}
                >
                  Log out of this device
                </button>
              </div>
            ) : (
              <form onSubmit={saveSection} className="border-t border-border">
                {section === "personal" && (
                  <div className="max-w-2xl space-y-8 py-8">
                    <label
                      htmlFor="profile-name"
                      className="block text-sm font-medium"
                    >
                      Display name
                      <input
                        id="profile-name"
                        className={fieldClassName}
                        value={draft.name}
                        onChange={(event) =>
                          updateDraft("name", event.target.value)
                        }
                        autoComplete="name"
                        maxLength={100}
                        required
                      />
                    </label>
                    <label
                      htmlFor="profile-email"
                      className="block text-sm font-medium"
                    >
                      Email address
                      <input
                        id="profile-email"
                        className={`${fieldClassName} cursor-not-allowed text-muted`}
                        value={user.email}
                        readOnly
                      />
                    </label>
                  </div>
                )}

                {section === "assistant" && (
                  <div className="max-w-3xl divide-y divide-border">
                    <div className="py-8">
                      <label
                        htmlFor="ai-assistant-name"
                        className="block text-sm font-medium"
                      >
                        Assistant name
                        <input
                          id="ai-assistant-name"
                          className={fieldClassName}
                          value={draft.aiName}
                          onChange={(event) =>
                            updateDraft("aiName", event.target.value)
                          }
                          minLength={2}
                          maxLength={30}
                          required
                          autoComplete="off"
                        />
                      </label>
                    </div>

                    <div
                      role="group"
                      aria-labelledby="assistant-personality-label"
                      className="pb-8 pt-8"
                    >
                      <h3
                        id="assistant-personality-label"
                        className="text-sm font-medium"
                      >
                        Personality
                      </h3>
                      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                        {personalityOptions.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={
                              draft.assistantPersonality === option.id
                            }
                            onClick={() =>
                              updateDraft("assistantPersonality", option.id)
                            }
                            className={`${buttonClassName} inline-flex items-center gap-2.5 ${
                              draft.assistantPersonality === option.id
                                ? "text-brand-blue dark:text-brand-cyan"
                                : "text-secondary hover:text-foreground"
                            }`}
                          >
                            <span
                              className={`flex size-4 items-center justify-center rounded-full border ${
                                draft.assistantPersonality === option.id
                                  ? "border-brand-azure"
                                  : "border-muted"
                              }`}
                            >
                              {draft.assistantPersonality === option.id && (
                                <span className="size-2 rounded-full bg-brand-azure" />
                              )}
                            </span>
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      role="group"
                      aria-labelledby="assistant-response-style-label"
                      className="pb-8 pt-8"
                    >
                      <h3
                        id="assistant-response-style-label"
                        className="text-sm font-medium"
                      >
                        Response length
                      </h3>
                      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                        {responseOptions.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={
                              draft.assistantResponseStyle === option.id
                            }
                            onClick={() =>
                              updateDraft("assistantResponseStyle", option.id)
                            }
                            className={`${buttonClassName} inline-flex items-center gap-2.5 ${
                              draft.assistantResponseStyle === option.id
                                ? "text-brand-blue dark:text-brand-cyan"
                                : "text-secondary hover:text-foreground"
                            }`}
                          >
                            <span
                              className={`flex size-4 items-center justify-center rounded-full border ${
                                draft.assistantResponseStyle === option.id
                                  ? "border-brand-azure"
                                  : "border-muted"
                              }`}
                            >
                              {draft.assistantResponseStyle === option.id && (
                                <span className="size-2 rounded-full bg-brand-azure" />
                              )}
                            </span>
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="max-w-xl py-8">
                      <label
                        htmlFor="assistant-language"
                        className="block text-sm font-medium"
                      >
                        Preferred language
                        <select
                          id="assistant-language"
                          className={fieldClassName}
                          value={draft.assistantLanguage}
                          onChange={(event) =>
                            updateDraft(
                              "assistantLanguage",
                              event.target.value as AssistantLanguage,
                            )
                          }
                        >
                          {languageOptions.map((language) => (
                            <option key={language} value={language}>
                              {language}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                )}

                {section === "regional" && (
                  <div className="max-w-3xl divide-y divide-border">
                    <div className="grid gap-3 py-8 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-8">
                      <label
                        htmlFor="profile-time-zone"
                        className="block pt-3 text-sm font-medium"
                      >
                        Time zone
                      </label>
                      <div>
                        <input
                          id="profile-time-zone"
                          className={fieldClassName}
                          value={draft.timeZone}
                          onChange={(event) =>
                            updateDraft("timeZone", event.target.value)
                          }
                          placeholder="Asia/Yangon"
                          autoComplete="off"
                          required
                        />
                        <div className="mt-2 flex items-center justify-between gap-3">
                          {detectedTimezone && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft("timeZone", detectedTimezone)
                              }
                              className="text-xs font-medium text-brand-blue hover:underline dark:text-brand-cyan"
                            >
                              Use device timezone · {detectedTimezone}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="grid gap-x-8 gap-y-6 py-8 sm:grid-cols-2">
                      <label
                        htmlFor="time-format"
                        className="block text-sm font-medium"
                      >
                        Time format
                        <select
                          id="time-format"
                          className={fieldClassName}
                          value={draft.timeFormat}
                          onChange={(event) =>
                            updateDraft(
                              "timeFormat",
                              event.target.value as TimeFormat,
                            )
                          }
                        >
                          <option value="twelve_hour">12-hour (2:30 PM)</option>
                          <option value="twenty_four_hour">
                            24-hour (14:30)
                          </option>
                        </select>
                      </label>
                      <label
                        htmlFor="date-format"
                        className="block text-sm font-medium"
                      >
                        Date format
                        <select
                          id="date-format"
                          className={fieldClassName}
                          value={draft.dateFormat}
                          onChange={(event) =>
                            updateDraft(
                              "dateFormat",
                              event.target.value as DateFormat,
                            )
                          }
                        >
                          <option value="month_day_year">
                            Month day, year
                          </option>
                          <option value="day_month_year">Day month year</option>
                          <option value="year_month_day">Year-month-day</option>
                        </select>
                      </label>
                      <label
                        htmlFor="week-start"
                        className="block text-sm font-medium"
                      >
                        First day of the week
                        <select
                          id="week-start"
                          className={fieldClassName}
                          value={draft.weekStartsOn}
                          onChange={(event) =>
                            updateDraft(
                              "weekStartsOn",
                              event.target.value as WeekStart,
                            )
                          }
                        >
                          <option value="sunday">Sunday</option>
                          <option value="monday">Monday</option>
                          <option value="saturday">Saturday</option>
                        </select>
                      </label>
                    </div>
                  </div>
                )}

                {error && (
                  <p role="alert" className="mt-5 text-sm text-danger">
                    {error}
                  </p>
                )}
                {saved && (
                  <p role="status" className="mt-5 text-sm text-success">
                    Settings saved.
                  </p>
                )}
                <div className="mt-8 flex flex-wrap items-center justify-end gap-6 border-t border-border py-5">
                  <button
                    type="button"
                    onClick={cancelChanges}
                    disabled={!sectionHasChanges() || saving}
                    className={`${buttonClassName} text-secondary hover:text-foreground hover:underline`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      !sectionHasChanges() ||
                      saving ||
                      (section === "personal" && !draft.name.trim()) ||
                      (section === "assistant" &&
                        (draft.aiName.trim().length < 2 ||
                          draft.aiName.trim().length > 30)) ||
                      (section === "regional" && !draft.timeZone.trim())
                    }
                    className={`${buttonClassName} font-semibold text-brand-blue hover:underline dark:text-brand-cyan`}
                  >
                    {saving ? "Saving..." : "Save changes"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
