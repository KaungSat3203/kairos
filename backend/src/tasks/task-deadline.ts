import { BadRequestException } from '@nestjs/common';
import {
  dateToLocalDateTime,
  localDateTimeToDate,
} from '../events/time-zone.js';

export type TaskDeadline = {
  dueDate: string | null;
  dueTime: string | null;
};

export function validateTaskDeadline(
  deadline: TaskDeadline,
  timeZone: string,
) {
  if (deadline.dueTime && !deadline.dueDate) {
    throw new BadRequestException('A due time requires a due date');
  }
  if (deadline.dueDate && deadline.dueTime) {
    localDateTimeToDate(
      `${deadline.dueDate}T${deadline.dueTime}`,
      timeZone,
    );
  }
}

export function isTaskOverdue(
  deadline: TaskDeadline,
  timeZone: string,
  now: Date,
) {
  if (!deadline.dueDate) return false;
  if (deadline.dueTime) {
    return (
      localDateTimeToDate(
        `${deadline.dueDate}T${deadline.dueTime}`,
        timeZone,
      ).getTime() < now.getTime()
    );
  }
  const today = dateToLocalDateTime(now, timeZone).slice(0, 10);
  return deadline.dueDate < today;
}
