import { BadRequestException } from '@nestjs/common';

type LocalDateTimeParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

function parseLocalDateTime(value: string): LocalDateTimeParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    throw new BadRequestException(
      'Date-times must use local YYYY-MM-DDTHH:mm format',
    );
  }

  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const parts = {
    year: Number(yearText),
    month: Number(monthText),
    day: Number(dayText),
    hour: Number(hourText),
    minute: Number(minuteText),
  };
  const check = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute),
  );
  if (
    check.getUTCFullYear() !== parts.year ||
    check.getUTCMonth() !== parts.month - 1 ||
    check.getUTCDate() !== parts.day ||
    parts.hour > 23 ||
    parts.minute > 59
  ) {
    throw new BadRequestException('Invalid local date-time');
  }
  return parts;
}

function partsAt(date: Date, timeZone: string): LocalDateTimeParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((result, part) => {
      result[part.type] = part.value;
      return result;
    }, {});

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

function sameParts(left: LocalDateTimeParts, right: LocalDateTimeParts) {
  return (
    left.year === right.year &&
    left.month === right.month &&
    left.day === right.day &&
    left.hour === right.hour &&
    left.minute === right.minute
  );
}

export function assertTimeZone(timeZone: string): void {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
  } catch {
    throw new BadRequestException('Invalid IANA time zone');
  }
}

export function localDateTimeToDate(value: string, timeZone: string): Date {
  assertTimeZone(timeZone);
  const requested = parseLocalDateTime(value);
  const localAsUtc = Date.UTC(
    requested.year,
    requested.month - 1,
    requested.day,
    requested.hour,
    requested.minute,
  );
  const possibleInstants = new Set<number>();

  for (const hours of [-36, -12, 0, 12, 36]) {
    const sample = new Date(localAsUtc + hours * 60 * 60 * 1000);
    const sampleParts = partsAt(sample, timeZone);
    const localClockAsUtc = Date.UTC(
      sampleParts.year,
      sampleParts.month - 1,
      sampleParts.day,
      sampleParts.hour,
      sampleParts.minute,
    );
    const offset = localClockAsUtc - sample.getTime();
    const candidate = localAsUtc - offset;
    if (sameParts(partsAt(new Date(candidate), timeZone), requested)) {
      possibleInstants.add(candidate);
    }
  }

  if (possibleInstants.size === 0) {
    throw new BadRequestException(
      'This local time does not exist in the configured time zone',
    );
  }
  if (possibleInstants.size > 1) {
    throw new BadRequestException(
      'This local time is ambiguous in the configured time zone; please clarify',
    );
  }
  const [instant] = possibleInstants;
  if (instant === undefined) {
    throw new BadRequestException('Could not resolve this local date-time');
  }
  return new Date(instant);
}

export function dateAtLocalMidnight(value: string, timeZone: string): Date {
  assertTimeZone(timeZone);
  const requested = parseLocalDateTime(`${value}T00:00`);
  const targetDay =
    requested.year * 10_000 + requested.month * 100 + requested.day;
  const utcMidnight = Date.UTC(
    requested.year,
    requested.month - 1,
    requested.day,
  );
  let lower = utcMidnight - 48 * 60 * 60 * 1000;
  let upper = utcMidnight + 48 * 60 * 60 * 1000;

  const localDayAt = (instant: number) => {
    const parts = partsAt(new Date(instant), timeZone);
    return parts.year * 10_000 + parts.month * 100 + parts.day;
  };
  const candidates = new Set<number>();

  for (const hours of [-36, -12, 0, 12, 36]) {
    const sample = new Date(utcMidnight + hours * 60 * 60 * 1000);
    const sampleParts = partsAt(sample, timeZone);
    const localClockAsUtc = Date.UTC(
      sampleParts.year,
      sampleParts.month - 1,
      sampleParts.day,
      sampleParts.hour,
      sampleParts.minute,
    );
    const candidate = utcMidnight - (localClockAsUtc - sample.getTime());
    if (localDayAt(candidate) >= targetDay) candidates.add(candidate);
  }

  if (candidates.size > 0) {
    return new Date(Math.min(...candidates));
  }

  if (localDayAt(upper) < targetDay) {
    throw new BadRequestException('Could not resolve local date boundary');
  }

  while (upper - lower > 1) {
    const middle = Math.floor((lower + upper) / 2);
    if (localDayAt(middle) < targetDay) {
      lower = middle;
    } else {
      upper = middle;
    }
  }

  return new Date(upper);
}

export function nextCalendarDate(value: string): string {
  const parts = parseLocalDateTime(`${value}T00:00`);
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
}

export function dateToLocalDateTime(date: Date, timeZone: string): string {
  const parts = partsAt(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}T${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

export function currentDateTimeInTimeZone(timeZone: string): string {
  return dateToLocalDateTime(new Date(), timeZone);
}
