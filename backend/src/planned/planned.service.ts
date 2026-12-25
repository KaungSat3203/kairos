import { Injectable } from '@nestjs/common';
import { EventsService } from '../events/events.service.js';
import {
  dateAtLocalMidnight,
  dateToLocalDateTime,
  localDateTimeToDate,
  nextCalendarDate,
} from '../events/time-zone.js';
import { TasksService } from '../tasks/tasks.service.js';

export type PlannedTaskItem = {
  type: 'task';
  id: string;
  title: string;
  description: string | null;
  completed: boolean;
  priority: 'low' | 'medium' | 'high';
  dueDate: string | null;
  dueTime: string | null;
  isOverdue: boolean;
  date: string | null;
  sortAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

export type PlannedEventItem = {
  type: 'event';
  id: string;
  title: string;
  description: string | null;
  status: 'scheduled' | 'cancelled' | 'completed' | 'missed';
  startAt: string;
  endAt: string;
  date: string;
  sortAt: string;
  createdAt: string;
  updatedAt: string;
};

export type PlannedItem = PlannedTaskItem | PlannedEventItem;

@Injectable()
export class PlannedService {
  private readonly historyPageSize = 10;

  constructor(
    private readonly tasksService: TasksService,
    private readonly eventsService: EventsService,
  ) {}

  async findAll(userId: string, historyPage = 0, now = new Date()) {
    const skip = historyPage * this.historyPageSize;
    if (!Number.isSafeInteger(skip)) {
      throw new RangeError('History page is too large');
    }

    const [tasks, events, completedTasks, pastEvents, timeZone] =
      await Promise.all([
        this.tasksService.findActiveForPlanned(userId),
        this.eventsService.findActiveForPlanned(userId, now),
        this.tasksService.findCompletedForPlanned(userId, {
          skip,
          take: this.historyPageSize,
        }),
        this.eventsService.findActivityForPlanned(userId, now, {
          skip,
          take: this.historyPageSize,
        }),
        this.eventsService.getUserTimeZone(userId),
      ]);

    const today = dateToLocalDateTime(now, timeZone).slice(0, 10);
    const taskItems: PlannedTaskItem[] = tasks.map((task) => ({
      type: 'task',
      id: task.id,
      title: task.title,
      description: task.description,
      completed: task.completed,
      priority: task.priority,
      dueDate: task.dueDate,
      dueTime: task.dueTime,
      isOverdue: task.isOverdue,
      date: task.dueDate,
      sortAt: task.dueDate
        ? task.dueTime
          ? localDateTimeToDate(
              `${task.dueDate}T${task.dueTime}`,
              timeZone,
            ).toISOString()
          : new Date(
              dateAtLocalMidnight(
                nextCalendarDate(task.dueDate),
                timeZone,
              ).getTime() - 1,
            ).toISOString()
        : null,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
      completedAt: task.completedAt?.toISOString() ?? null,
    }));

    const eventItems: PlannedEventItem[] = events
      .filter((event) => event.endAt > now)
      .map((event) => {
        const startAtLocal = dateToLocalDateTime(event.startAt, timeZone);
        return {
          type: 'event',
          id: event.id,
          title: event.title,
          description: event.description,
          status: event.status,
          startAt: event.startAt.toISOString(),
          endAt: event.endAt.toISOString(),
          date: startAtLocal.slice(0, 10),
          sortAt: event.startAt.toISOString(),
          createdAt: event.createdAt.toISOString(),
          updatedAt: event.updatedAt.toISOString(),
        };
      });

    const completedTaskItems = completedTasks.data.map((task) => ({
      type: 'task' as const,
      id: task.id,
      title: task.title,
      description: task.description,
      completed: true,
      priority: task.priority,
      dueDate: task.dueDate,
      dueTime: task.dueTime,
      isOverdue: task.isOverdue,
      date: task.dueDate,
      sortAt: task.completedAt?.toISOString() ?? null,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
      completedAt: task.completedAt?.toISOString() ?? null,
      archived: task.completedAt
        ? task.completedAt.getTime() <= now.getTime() - 30 * 24 * 60 * 60 * 1000
        : false,
    }));

    const pastEventItems: PlannedEventItem[] = pastEvents.data.map((event) => ({
      type: 'event',
      id: event.id,
      title: event.title,
      description: event.description,
      status: event.status,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt.toISOString(),
      date: dateToLocalDateTime(event.startAt, timeZone).slice(0, 10),
      sortAt: event.endAt.toISOString(),
      createdAt: event.createdAt.toISOString(),
      updatedAt: event.updatedAt.toISOString(),
    }));

    const recentTaskCutoff = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const recentCompletedTasks = completedTaskItems.filter(
      (task) =>
        task.completedAt &&
        new Date(task.completedAt).getTime() >= recentTaskCutoff,
    );
    const olderCompletedTasks = completedTaskItems.filter(
      (task) =>
        !task.completedAt ||
        new Date(task.completedAt).getTime() < recentTaskCutoff,
    );

    const items: PlannedItem[] = [...taskItems, ...eventItems];
    items.sort((left, right) => {
      if (left.sortAt === null) return right.sortAt === null ? 0 : 1;
      if (right.sortAt === null) return -1;
      return (
        left.sortAt.localeCompare(right.sortAt) ||
        left.type.localeCompare(right.type) ||
        left.id.localeCompare(right.id)
      );
    });

    return {
      timeZone,
      today,
      items,
      activity: {
        completedTasks: completedTaskItems,
        recentCompletedTasks,
        olderCompletedTasks,
        pastEvents: pastEventItems,
        historyPage,
        pageSize: this.historyPageSize,
        hasMoreCompletedTasks:
          skip + completedTasks.data.length < completedTasks.total,
        hasMorePastEvents: skip + pastEvents.data.length < pastEvents.total,
      },
    };
  }
}
