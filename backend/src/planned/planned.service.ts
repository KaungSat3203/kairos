import { Injectable } from '@nestjs/common';
import { EventsService } from '../events/events.service.js';
import {
  dateAtLocalMidnight,
  dateToLocalDateTime,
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
  date: string | null;
  sortAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PlannedEventItem = {
  type: 'event';
  id: string;
  title: string;
  description: string | null;
  status: 'scheduled';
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
  constructor(
    private readonly tasksService: TasksService,
    private readonly eventsService: EventsService,
  ) {}

  async findAll(userId: string) {
    const [tasks, events, timeZone] = await Promise.all([
      this.tasksService.findAllForPlanned(userId),
      this.eventsService.findScheduled(userId),
      this.eventsService.getUserTimeZone(userId),
    ]);

    const taskItems: PlannedTaskItem[] = tasks.map((task) => ({
      type: 'task',
      id: task.id,
      title: task.title,
      description: task.description,
      completed: task.completed,
      priority: task.priority,
      dueDate: task.dueDate,
      date: task.dueDate,
      sortAt: task.dueDate
        ? dateAtLocalMidnight(task.dueDate, timeZone).toISOString()
        : null,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
    }));

    const eventItems: PlannedEventItem[] = events.map((event) => {
      const startAtLocal = dateToLocalDateTime(event.startAt, timeZone);
      return {
        type: 'event',
        id: event.id,
        title: event.title,
        description: event.description,
        status: 'scheduled',
        startAt: event.startAt.toISOString(),
        endAt: event.endAt.toISOString(),
        date: startAtLocal.slice(0, 10),
        sortAt: event.startAt.toISOString(),
        createdAt: event.createdAt.toISOString(),
        updatedAt: event.updatedAt.toISOString(),
      };
    });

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

    return { timeZone, items };
  }
}
