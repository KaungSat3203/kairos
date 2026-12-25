import { BadRequestException } from '@nestjs/common';
import { isTaskOverdue, validateTaskDeadline } from './task-deadline.js';

describe('task deadline calculations', () => {
  it('keeps date-only deadlines open until the user local date has passed', () => {
    const deadline = { dueDate: '2026-12-25', dueTime: null };

    expect(
      isTaskOverdue(
        deadline,
        'Asia/Yangon',
        new Date('2026-12-25T17:00:00.000Z'),
      ),
    ).toBe(false);
    expect(
      isTaskOverdue(
        deadline,
        'Asia/Yangon',
        new Date('2026-12-25T17:30:00.000Z'),
      ),
    ).toBe(true);
  });

  it('uses the exact local due time as the overdue boundary', () => {
    const deadline = { dueDate: '2026-12-25', dueTime: '17:00' };

    expect(
      isTaskOverdue(
        deadline,
        'Asia/Yangon',
        new Date('2026-12-25T10:29:00.000Z'),
      ),
    ).toBe(false);
    expect(
      isTaskOverdue(
        deadline,
        'Asia/Yangon',
        new Date('2026-12-25T10:31:00.000Z'),
      ),
    ).toBe(true);
  });

  it('keeps the entered wall time when evaluating it in another saved time zone', () => {
    const deadline = { dueDate: '2026-12-25', dueTime: '17:00' };
    const now = new Date('2026-12-25T16:00:00.000Z');

    expect(isTaskOverdue(deadline, 'Asia/Yangon', now)).toBe(true);
    expect(isTaskOverdue(deadline, 'America/New_York', now)).toBe(false);
  });

  it('uses the saved time zone when the local calendar day changes', () => {
    const deadline = { dueDate: '2026-12-25', dueTime: null };

    expect(
      isTaskOverdue(
        deadline,
        'America/New_York',
        new Date('2026-12-26T04:59:00.000Z'),
      ),
    ).toBe(false);
    expect(
      isTaskOverdue(
        deadline,
        'America/New_York',
        new Date('2026-12-26T05:00:00.000Z'),
      ),
    ).toBe(true);
  });

  it('requires a date for a due time and rejects invalid local times', () => {
    expect(() =>
      validateTaskDeadline(
        { dueDate: null, dueTime: '17:00' },
        'Asia/Yangon',
      ),
    ).toThrow(BadRequestException);
    expect(() =>
      validateTaskDeadline(
        { dueDate: '2026-03-08', dueTime: '02:30' },
        'America/New_York',
      ),
    ).toThrow(BadRequestException);
  });
});
