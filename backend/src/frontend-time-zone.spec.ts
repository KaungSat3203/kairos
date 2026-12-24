import {
  detectBrowserTimezone,
  formatDateInTimezone,
  formatTimeInTimezone,
  getGreetingInTimezone,
  getLocalDateInTimezone,
  normalizeTimeZone,
} from '../../frontend/src/lib/time-zone.js';

describe('frontend timezone utilities', () => {
  it('detects a valid browser timezone or reports it unavailable', () => {
    const detected = detectBrowserTimezone();
    expect(detected === null || normalizeTimeZone(detected) === detected).toBe(
      true,
    );
  });

  it('falls back to UTC for missing and invalid timezone values', () => {
    expect(normalizeTimeZone(undefined)).toBe('UTC');
    expect(normalizeTimeZone('Not/A_Timezone')).toBe('UTC');
    expect(
      formatTimeInTimezone('2026-12-25T00:00:00.000Z', 'Not/A_Timezone'),
    ).toBe('12:00 AM');
  });

  it.each([
    ['Asia/Yangon', '2026-12-25'],
    ['Asia/Bangkok', '2026-12-25'],
    ['America/New_York', '2026-12-24'],
  ])('gets the local calendar date in %s', (timeZone, expected) => {
    expect(
      getLocalDateInTimezone(new Date('2026-12-24T18:00:00.000Z'), timeZone),
    ).toBe(expected);
  });

  it.each([
    ['2026-12-23T22:29:00.000Z', 'Good night'],
    ['2026-12-23T22:30:00.000Z', 'Good morning'],
    ['2026-12-24T05:30:00.000Z', 'Good afternoon'],
    ['2026-12-24T10:30:00.000Z', 'Good evening'],
    ['2026-12-24T14:30:00.000Z', 'Good night'],
  ])('chooses the greeting for local time %s', (instant, expected) => {
    expect(getGreetingInTimezone(new Date(instant), 'Asia/Yangon')).toBe(
      expected,
    );
  });

  it('formats event timestamps in the profile timezone and date-only values without shifting', () => {
    expect(
      formatTimeInTimezone('2026-12-25T02:30:00.000Z', 'Asia/Yangon'),
    ).toBe('9:00 AM');
    expect(formatDateInTimezone('2026-12-25', 'America/Los_Angeles')).toBe(
      'Friday, December 25',
    );
  });

  it('uses the selected regional date and time formats', () => {
    const instant = '2026-12-25T14:30:00.000Z';

    expect(
      formatDateInTimezone(instant, 'UTC', undefined, 'day_month_year'),
    ).toBe('25 Dec 2026');
    expect(
      formatDateInTimezone(instant, 'UTC', undefined, 'year_month_day'),
    ).toBe('2026-12-25');
    expect(formatTimeInTimezone(instant, 'UTC', 'twenty_four_hour')).toBe(
      '14:30',
    );
  });
});
