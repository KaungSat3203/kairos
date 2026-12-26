import { DashboardService } from './dashboard.service.js';
import type {
  PlannedEventItem,
  PlannedItem,
  PlannedTaskItem,
} from '../planned/planned.service.js';

function task(
  id: string,
  dueDate: string | null,
  completed = false,
  priority: PlannedTaskItem['priority'] = 'medium',
  isOverdue = false,
): PlannedTaskItem {
  return {
    type: 'task',
    id,
    title: id,
    description: null,
    completed,
    priority,
    dueDate,
    dueTime: null,
    isOverdue,
    date: dueDate,
    sortAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function event(
  id: string,
  startAt: string,
  endAt: string,
  date: string,
): PlannedEventItem {
  return {
    type: 'event',
    id,
    title: id,
    description: null,
    status: 'scheduled',
    startAt,
    endAt,
    date,
    sortAt: startAt,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('DashboardService', () => {
  it('aggregates timezone-local tasks and events and orders priorities', async () => {
    const plannedService = {
      findAll: vi.fn().mockResolvedValue({
        timeZone: 'America/New_York',
        items: [
          task('overdue', '2026-03-07', false, 'low', true),
          task('open-today', '2026-03-08', false, 'medium'),
          task('future-high', '2026-03-12', false, 'high'),
          event(
            'overnight',
            '2026-03-08T04:30:00.000Z',
            '2026-03-08T05:30:00.000Z',
            '2026-03-07',
          ),
          event(
            'next',
            '2026-03-08T17:00:00.000Z',
            '2026-03-08T18:00:00.000Z',
            '2026-03-08',
          ),
          event(
            'tomorrow-local',
            '2026-03-09T04:15:00.000Z',
            '2026-03-09T05:00:00.000Z',
            '2026-03-09',
          ),
        ] satisfies PlannedItem[],
      }),
    };
    const tasksService = {
      findDueInRange: vi.fn().mockResolvedValue([
        task('completed-today', '2026-03-08', true, 'high'),
        task('open-today', '2026-03-08', false, 'medium'),
      ]),
    };
    const service = new DashboardService(
      plannedService as never,
      tasksService as never,
    );

    const result = await service.findOverview(
      'user_123',
      new Date('2026-03-08T16:00:00.000Z'),
    );

    expect(plannedService.findAll).toHaveBeenCalledWith('user_123');
    expect(tasksService.findDueInRange).toHaveBeenCalledWith(
      'user_123',
      '2026-03-08',
      '2026-03-08',
    );
    expect(result.date).toBe('2026-03-08');
    expect(result.summary).toEqual({
      tasksDueToday: 2,
      completedTasksDueToday: 1,
      tasksRemainingToday: 1,
      eventsToday: 2,
      completionRate: 50,
    });
    expect(
      result.todayEvents.map(({ id, currentStatus, isNext }) => ({
        id,
        currentStatus,
        isNext,
      })),
    ).toEqual([
      { id: 'overnight', currentStatus: 'past', isNext: false },
      { id: 'next', currentStatus: 'upcoming', isNext: true },
    ]);
    expect(result.priorityTasks.map(({ id }) => id)).toEqual([
      'overdue',
      'future-high',
      'open-today',
    ]);
    expect(result.upcomingItems.map(({ id }) => id)).toEqual([
      'next',
      'open-today',
      'tomorrow-local',
      'future-high',
    ]);
    expect(result.dailyInsight).toContain('overdue');
    expect(result.openTasksCount).toBe(3);
  });

  it('returns an empty-state insight and no percentage when no tasks are due', async () => {
    const plannedService = {
      findAll: vi.fn().mockResolvedValue({ timeZone: 'UTC', items: [] }),
    };
    const tasksService = { findDueInRange: vi.fn().mockResolvedValue([]) };
    const service = new DashboardService(
      plannedService as never,
      tasksService as never,
    );

    const result = await service.findOverview(
      'user_123',
      new Date('2026-12-24T12:00:00.000Z'),
    );

    expect(result.summary).toEqual({
      tasksDueToday: 0,
      completedTasksDueToday: 0,
      tasksRemainingToday: 0,
      eventsToday: 0,
      completionRate: null,
    });
    expect(result.dailyInsight).toContain('day looks clear');
    expect(result.todayEvents).toEqual([]);
    expect(result.priorityTasks).toEqual([]);
    expect(result.upcomingItems).toEqual([]);
  });

  it('formats the next scheduled event in the user timezone', async () => {
    const plannedService = {
      findAll: vi.fn().mockResolvedValue({
        timeZone: 'Asia/Kolkata',
        items: [
          event(
            'design review',
            '2026-08-05T06:00:00.000Z',
            '2026-08-05T07:00:00.000Z',
            '2026-08-05',
          ),
        ] satisfies PlannedItem[],
      }),
    };
    const tasksService = { findDueInRange: vi.fn().mockResolvedValue([]) };
    const service = new DashboardService(
      plannedService as never,
      tasksService as never,
    );

    const result = await service.findOverview(
      'user_123',
      new Date('2026-08-05T05:00:00.000Z'),
    );

    expect(result.dailyInsight).toBe(
      'Your next event is “design review”, starting at 11:30.',
    );
  });
});
