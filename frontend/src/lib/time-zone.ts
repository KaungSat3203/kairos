const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export type DateFormat = "month_day_year" | "day_month_year" | "year_month_day";
export type TimeFormat = "twelve_hour" | "twenty_four_hour";

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(timeZone: string | null | undefined): string {
  return isValidTimeZone(timeZone) ? timeZone : "UTC";
}

export function detectBrowserTimezone(): string | null {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(detected) ? detected : null;
  } catch {
    return null;
  }
}

export function getLocalDateInTimezone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: normalizeTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((result, part) => {
      result[part.type] = part.value;
      return result;
    }, {});
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function getHourInTimezone(date: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat("en", {
    timeZone: normalizeTimeZone(timeZone),
    hour: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(date)
    .find((part) => part.type === "hour")?.value;
  return Number(hour ?? "0");
}

export function getGreetingInTimezone(date: Date, timeZone: string): string {
  const hour = getHourInTimezone(date, timeZone);
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Good night";
}

export function formatDateInTimezone(
  value: Date | string,
  timeZone: string,
  options?: Intl.DateTimeFormatOptions,
  dateFormat?: DateFormat,
): string {
  const isDateOnly = typeof value === "string" && DATE_ONLY_PATTERN.test(value);
  const date = isDateOnly
    ? new Date(`${value}T12:00:00.000Z`)
    : value instanceof Date
      ? value
      : new Date(value);
  if (!options && dateFormat === "year_month_day") {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: isDateOnly ? "UTC" : normalizeTimeZone(timeZone),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .reduce<Record<string, string>>((result, part) => {
        result[part.type] = part.value;
        return result;
      }, {});
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  const locale =
    dateFormat === "day_month_year"
      ? "en-GB"
      : dateFormat === "month_day_year"
        ? "en-US"
        : "en";
  const dateOptions =
    options ??
    (dateFormat
      ? { month: "short", day: "numeric", year: "numeric" }
      : { weekday: "long", month: "long", day: "numeric" });
  return new Intl.DateTimeFormat(locale, {
    ...dateOptions,
    timeZone: isDateOnly ? "UTC" : normalizeTimeZone(timeZone),
  }).format(date);
}

export function formatTimeInTimezone(
  value: Date | string,
  timeZone: string,
  timeFormat: TimeFormat = "twelve_hour",
) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en", {
    timeZone: normalizeTimeZone(timeZone),
    hour: "numeric",
    minute: "2-digit",
    hourCycle: timeFormat === "twenty_four_hour" ? "h23" : "h12",
  }).format(date);
}

export function formatTimeOfDay(
  value: string,
  timeFormat: TimeFormat = "twelve_hour",
) {
  const [hour, minute] = value.split(":").map(Number);
  const time = new Date(Date.UTC(2000, 0, 1, hour, minute));
  return new Intl.DateTimeFormat("en", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: timeFormat === "twenty_four_hour" ? "h23" : "h12",
  }).format(time);
}

export function addCalendarDays(value: string, count: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + count));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function calendarDaysBetween(start: string, end: string): number {
  const [startYear, startMonth, startDay] = start.split("-").map(Number);
  const [endYear, endMonth, endDay] = end.split("-").map(Number);
  return (
    (Date.UTC(endYear, endMonth - 1, endDay) -
      Date.UTC(startYear, startMonth - 1, startDay)) /
    86_400_000
  );
}
