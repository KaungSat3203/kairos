import { Injectable } from '@nestjs/common';
import type {
  PlannedEventItem,
  PlannedTaskItem,
} from '../planned/planned.service.js';
import { PlannedService } from '../planned/planned.service.js';
import {
  dateAtLocalMidnight,
  dateToLocalDateTime,
  nextCalendarDate,
} from '../events/time-zone.js';
import { TasksService } from '../tasks/tasks.service.js';

type EventDayStatus = 'upcoming' | 'in-progress' | 'past';

type DashboardEvent = PlannedEventItem & {
  currentStatus: EventDayStatus;
  isNext: boolean;
};

type UpcomingItem =
  (PlannedTaskItem & { date: string }) | (PlannedEventItem & { date: string });

@Injectable()
export class DashboardService {
  constructor(
    private readonly plannedService: PlannedService,
    private readonly tasksService: TasksService,
  ) {}

  async findOverview(userId: string, now = new Date()) {
    const planned = await this.plannedService.findAll(userId);
    const today = dateToLocalDateTime(now, planned.timeZone).slice(0, 10);
    const tomorrow = nextCalendarDate(today);
    const startOfDay = dateAtLocalMidnight(today, planned.timeZone);
    const endOfDay = dateAtLocalMidnight(tomorrow, planned.timeZone);
    const dueTodayTasks = await this.tasksService.findDueInRange(
      userId,
      today,
      today,
    );
    const tasks = planned.items.filter(
      (item): item is PlannedTaskItem => item.type === 'task',
    );
    const events = planned.items.filter(
      (item): item is PlannedEventItem => item.type === 'event',
    );
    const dueToday = dueTodayTasks.filter((task) => !task.isOverdue);
    const completedTasksDueToday = dueToday.filter(
      (task) => task.completed,
    ).length;
    const tasksRemainingToday = dueToday.filter(
      (task) => !task.completed,
    ).length;
    const todayEvents = events
      .filter(
        (event) =>
          new Date(event.startAt) < endOfDay &&
          new Date(event.endAt) > startOfDay,
      )
      .sort(
        (left, right) =>
          left.startAt.localeCompare(right.startAt) ||
          left.id.localeCompare(right.id),
      );
    const nextEvent = todayEvents.find(
      (event) => new Date(event.startAt) > now,
    );
    const eventDetails: DashboardEvent[] = todayEvents.map((event) => ({
      ...event,
      currentStatus:
        new Date(event.endAt) <= now
          ? 'past'
          : new Date(event.startAt) <= now
            ? 'in-progress'
            : 'upcoming',
      isNext: event.id === nextEvent?.id,
    }));
    const incompleteTasks = tasks.filter((task) => !task.completed);
    const priorityTasks = [...incompleteTasks]
      .sort((left, right) => {
        const categoryDifference =
          this.priorityCategory(left, today) -
          this.priorityCategory(right, today);
        if (categoryDifference !== 0) return categoryDifference;
        if (left.dueDate !== right.dueDate) {
          if (left.dueDate === null) return 1;
          if (right.dueDate === null) return -1;
          return left.dueDate.localeCompare(right.dueDate);
        }
        if (left.dueTime !== right.dueTime) {
          if (left.dueTime === null) return 1;
          if (right.dueTime === null) return -1;
          return left.dueTime.localeCompare(right.dueTime);
        }
        return (
          this.priorityRank(right.priority) -
            this.priorityRank(left.priority) || left.id.localeCompare(right.id)
        );
      })
      .slice(0, 5);
    const upcomingItems = this.getUpcomingItems(
      incompleteTasks,
      events,
      today,
      now,
      planned.timeZone,
    );
    const overdueCount = incompleteTasks.filter(
      (task) => task.isOverdue,
    ).length;
    const dailyInsight = this.createDailyInsight({
      today,
      timeZone: planned.timeZone,
      dueTodayCount: dueToday.length,
      tasksRemainingToday,
      overdueCount,
      priorityTasks,
      todayEvents: eventDetails,
      upcomingItems,
    });

    return {
      date: today,
      timeZone: planned.timeZone,
      openTasksCount: incompleteTasks.length,
      summary: {
        tasksDueToday: dueToday.length,
        completedTasksDueToday,
        tasksRemainingToday,
        eventsToday: eventDetails.length,
        completionRate:
          dueToday.length === 0
            ? null
            : Math.round((completedTasksDueToday / dueToday.length) * 100),
      },
      todayEvents: eventDetails,
      priorityTasks,
      upcomingItems,
      dailyInsight,
    };
  }

  private priorityCategory(task: PlannedTaskItem, today: string) {
    if (task.isOverdue) return 0;
    if (task.priority === 'high') return 1;
    if (task.dueDate === today) return 2;
    if (task.dueDate !== null) return 3;
    return 4;
  }

  private priorityRank(priority: PlannedTaskItem['priority']) {
    return priority === 'high' ? 3 : priority === 'medium' ? 2 : 1;
  }

  private getUpcomingItems(
    tasks: PlannedTaskItem[],
    events: PlannedEventItem[],
    today: string,
    now: Date,
    timeZone: string,
  ): UpcomingItem[] {
    const datedTasks = tasks.filter(
      (task): task is PlannedTaskItem & { dueDate: string } =>
        task.dueDate !== null && task.dueDate >= today && !task.isOverdue,
    );
    const candidates = [
      ...datedTasks.map((task) => ({
        item: { ...task, date: task.dueDate },
        sortAt: task.sortAt
          ? new Date(task.sortAt).getTime()
          : dateAtLocalMidnight(
              nextCalendarDate(task.dueDate),
              timeZone,
            ).getTime() - 1,
      })),
      ...events
        .filter((event) => new Date(event.startAt).getTime() >= now.getTime())
        .map((event) => ({
          item: {
            ...event,
            date: dateToLocalDateTime(new Date(event.startAt), timeZone).slice(
              0,
              10,
            ),
          },
          sortAt: new Date(event.startAt).getTime(),
        })),
    ];

    return candidates
      .sort(
        (left, right) =>
          left.sortAt - right.sortAt ||
          left.item.type.localeCompare(right.item.type) ||
          left.item.id.localeCompare(right.item.id),
      )
      .slice(0, 5)
      .map(({ item }) => item);
  }

  private createDailyInsight({
    today,
    timeZone,
    dueTodayCount,
    tasksRemainingToday,
    overdueCount,
    priorityTasks,
    todayEvents,
    upcomingItems,
  }: {
    today: string;
    timeZone: string;
    dueTodayCount: number;
    tasksRemainingToday: number;
    overdueCount: number;
    priorityTasks: PlannedTaskItem[];
    todayEvents: DashboardEvent[];
    upcomingItems: UpcomingItem[];
  }) {
    if (overdueCount > 0) {
      const firstOverdue = priorityTasks.find(
        (task) => task.dueDate !== null && task.dueDate < today,
      );
      return firstOverdue
        ? `You have ${overdueCount} overdue ${overdueCount === 1 ? 'task' : 'tasks'}. Consider starting with “${firstOverdue.title}”.`
        : `You have ${overdueCount} overdue ${overdueCount === 1 ? 'task' : 'tasks'} to review.`;
    }

    if (tasksRemainingToday > 0) {
      const firstDueToday = priorityTasks.find(
        (task) => task.dueDate === today,
      );
      const taskNoun = tasksRemainingToday === 1 ? 'task' : 'tasks';
      return firstDueToday
        ? `${tasksRemainingToday} ${taskNoun} ${tasksRemainingToday === 1 ? 'is' : 'are'} due today. “${firstDueToday.title}” is a good place to start.`
        : `${tasksRemainingToday} ${taskNoun} ${tasksRemainingToday === 1 ? 'is' : 'are'} still due today.`;
    }

    const nextEvent = todayEvents.find((event) => event.isNext);
    if (nextEvent) {
      const time = dateToLocalDateTime(
        new Date(nextEvent.startAt),
        timeZone,
      ).slice(11);
      return `Your next event is “${nextEvent.title}”, starting at ${time}.`;
    }

    const activeEvent = todayEvents.find(
      (event) => event.currentStatus === 'in-progress',
    );
    if (activeEvent) {
      return `“${activeEvent.title}” is currently in progress.`;
    }

    if (dueTodayCount > 0 && todayEvents.length > 0) {
      return `Your tasks due today are marked complete, and you have ${todayEvents.length} scheduled ${todayEvents.length === 1 ? 'event' : 'events'} today.`;
    }

    if (upcomingItems.length > 0) {
      const next = upcomingItems[0];
      if (next?.type === 'task') {
        return `Your next task deadline is “${next.title}” on ${next.date}.`;
      }
      if (next?.type === 'event') {
        return `Your next event is “${next.title}” on ${next.date}.`;
      }
    }

    if (priorityTasks.some((task) => task.dueDate === null)) {
      return 'You have open tasks without due dates. Consider choosing one to focus on today.';
    }

    return 'Your day looks clear so far. Add a task or event whenever something needs a place.';
  }
}
