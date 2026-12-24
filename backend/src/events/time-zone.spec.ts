import { BadRequestException } from '@nestjs/common';
import {
  dateAtLocalMidnight,
  dateToLocalDateTime,
  localDateTimeToDate,
  nextCalendarDate,
} from './time-zone.js';

describe('event time-zone conversion', () => {
  it('converts configured local time to and from an instant', () => {
    const instant = localDateTimeToDate('2026-12-25T09:00', 'Asia/Yangon');

    expect(instant.toISOString()).toBe('2026-12-25T02:30:00.000Z');
    expect(dateToLocalDateTime(instant, 'Asia/Yangon')).toBe(
      '2026-12-25T09:00',
    );
  });

  it('uses calendar-day boundaries in the configured time zone', () => {
    expect(dateAtLocalMidnight('2026-12-25', 'Asia/Yangon').toISOString()).toBe(
      '2026-12-24T17:30:00.000Z',
    );
    expect(nextCalendarDate('2026-12-31')).toBe('2027-01-01');
  });

  it.each([
    ['Asia/Yangon', '2026-12-25T02:30:00.000Z', '2026-12-25T09:00'],
    ['Asia/Bangkok', '2026-12-25T02:00:00.000Z', '2026-12-25T09:00'],
  ])('converts %s wall time to a UTC instant and back', (timeZone, instant, local) => {
    expect(localDateTimeToDate(local, timeZone).toISOString()).toBe(instant);
    expect(dateToLocalDateTime(new Date(instant), timeZone)).toBe(local);
  });

  it('keeps the users local date when the UTC date is still the previous day', () => {
    const instant = new Date('2026-12-24T18:00:00.000Z');

    expect(dateToLocalDateTime(instant, 'Asia/Yangon')).toBe(
      '2026-12-25T00:30',
    );
    expect(dateToLocalDateTime(instant, 'Asia/Bangkok')).toBe(
      '2026-12-25T01:00',
    );
  });

  it('uses 23-hour and 25-hour day boundaries across daylight-saving changes', () => {
    const springStart = dateAtLocalMidnight(
      '2026-03-08',
      'America/New_York',
    );
    const springEnd = dateAtLocalMidnight('2026-03-09', 'America/New_York');
    const autumnStart = dateAtLocalMidnight(
      '2026-11-01',
      'America/New_York',
    );
    const autumnEnd = dateAtLocalMidnight('2026-11-02', 'America/New_York');

    expect(springStart.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(springEnd.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(autumnStart.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(autumnEnd.toISOString()).toBe('2026-11-02T05:00:00.000Z');
  });

  it('starts a local day at the first valid instant when daylight saving skips midnight', () => {
    const dayStart = dateAtLocalMidnight(
      '2018-11-04',
      'America/Sao_Paulo',
    );

    expect(dayStart.toISOString()).toBe('2018-11-04T03:00:00.000Z');
    expect(dateToLocalDateTime(dayStart, 'America/Sao_Paulo')).toBe(
      '2018-11-04T01:00',
    );
  });

  it('rejects invalid IANA zones', () => {
    expect(() => dateAtLocalMidnight('2026-12-25', 'Not/A_Timezone')).toThrow(
      BadRequestException,
    );
  });

  it.each([
    ['nonexistent daylight-saving time', '2026-03-08T02:30'],
    ['ambiguous daylight-saving time', '2026-11-01T01:30'],
    ['invalid calendar date', '2026-02-30T10:00'],
  ])('rejects %s', (_caseName, value) => {
    expect(() => localDateTimeToDate(value, 'America/New_York')).toThrow(
      BadRequestException,
    );
  });
});
