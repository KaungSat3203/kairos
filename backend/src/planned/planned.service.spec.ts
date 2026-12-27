import { PlannedService } from './planned.service.js';

describe('PlannedService', () => {
  const now = new Date('2026-12-25T02:00:00.000Z');
  const timeZone = 'Asia/Yangon';

  function createService({
    tasks = [],
    events = [],
    completedTasks = [],
    pastEvents = [],
  }: {
    tasks?: Record<string, unknown>[];
    events?: Record<string, unknown>[];
    completedTasks?: Record<string, unknown>[];
    pastEvents?: Record<string, unknown>[];
  } = {}) {
    const tasksService = {
      findActiveForPlanned: vi.fn().mockResolvedValue(tasks),
      findCompletedForPlanned: vi.fn().mockResolvedValue({
        data: completedTasks,
        total: completedTasks.length,
      }),
    };
    const eventsService = {
      findActiveForPlanned: vi.fn().mockResolvedValue(events),
      findActivityForPlanned: vi.fn().mockResolvedValue({
        data: pastEvents,
        total: pastEvents.length,
      }),
      getUserTimeZone: vi.fn().mockResolvedValue(timeZone),
    };
    return {
      service: new PlannedService(
        tasksService as never,
        eventsService as never,
      ),
      tasksService,
      eventsService,
    };
  }

  it('returns only active owner-scoped tasks and events in chronological order', async () => {
    const task = {
      id: 'overdue_task',
      title: 'Finish the draft',
      description: null,
      completed: false,
      priority: 'high',
      dueDate: '2026-12-24',
      completedAt: null,
      createdAt: new Date('2026-12-20T05:00:00.000Z'),
      updatedAt: new Date('2026-12-20T05:00:00.000Z'),
    };
    const futureEvent = {
      id: 'future_event',
      title: 'Team meeting',
      description: null,
      status: 'scheduled',
      startAt: new Date('2026-12-25T04:00:00.000Z'),
      endAt: new Date('2026-12-25T05:00:00.000Z'),
      createdAt: new Date('2026-12-20T05:00:00.000Z'),
      updatedAt: new Date('2026-12-20T05:00:00.000Z'),
    };
    const endedScheduledEvent = {
      ...futureEvent,
      id: 'ended_event',
      endAt: new Date('2026-12-25T01:00:00.000Z'),
    };
    const { service, tasksService, eventsService } = createService({
      tasks: [task],
      events: [futureEvent, endedScheduledEvent],
    });

    const result = await service.findAll('authenticated_user', 0, now);

    expect(tasksService.findActiveForPlanned).toHaveBeenCalledWith(
      'authenticated_user',
    );
    expect(eventsService.findActiveForPlanned).toHaveBeenCalledWith(
      'authenticated_user',
      now,
    );
    expect(eventsService.getUserTimeZone).toHaveBeenCalledWith(
      'authenticated_user',
    );
    expect(result.timeZone).toBe(timeZone);
    expect(result.today).toBe('2026-12-25');
    expect(result.items.map((item) => item.id)).toEqual([
      'overdue_task',
      'future_event',
    ]);
    expect(result.items[0]).toMatchObject({
      type: 'task',
      dueDate: '2026-12-24',
      completedAt: null,
    });
    expect(result.items[1]).toMatchObject({
      type: 'event',
      status: 'scheduled',
      date: '2026-12-25',
    });
  });

  it('keeps undated active tasks undated and pages completed task history', async () => {
    const undatedTask = {
      id: 'undated_task',
      title: 'Unscheduled task',
      description: null,
      completed: false,
      priority: 'medium',
      dueDate: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const completedTask = {
      ...undatedTask,
      id: 'old_completed_task',
      completed: true,
      completedAt: new Date('2026-11-20T05:00:00.000Z'),
    };
    const recentTask = {
      ...completedTask,
      id: 'recent_completed_task',
      completedAt: new Date('2026-12-19T05:00:00.000Z'),
    };
    const weekOldTask = {
      ...completedTask,
      id: 'week_old_completed_task',
      completedAt: new Date('2026-12-17T05:00:00.000Z'),
    };
    const { service, tasksService, eventsService } = createService({
      tasks: [undatedTask],
      completedTasks: [recentTask, weekOldTask, completedTask],
    });

    const result = await service.findAll('user_123', 2, now);

    expect(result.items[0]).toMatchObject({
      id: 'undated_task',
      date: null,
      sortAt: null,
    });
    expect(
      result.activity.completedTasks.find(
        (task) => task.id === 'old_completed_task',
      ),
    ).toMatchObject({
      completed: true,
      archived: true,
    });
    expect(result.activity.recentCompletedTasks.map((task) => task.id)).toEqual(
      ['recent_completed_task'],
    );
    expect(result.activity.olderCompletedTasks.map((task) => task.id)).toEqual([
      'week_old_completed_task',
      'old_completed_task',
    ]);
    expect(tasksService.findCompletedForPlanned).toHaveBeenCalledWith(
      'user_123',
      { skip: 10, take: 5 },
    );
    expect(eventsService.findActivityForPlanned).toHaveBeenCalledWith(
      'user_123',
      now,
      { skip: 10, take: 5 },
    );
    expect(result.activity.pageSize).toBe(5);
  });

  it('retains event outcomes in activity without changing their status', async () => {
    const pastEvent = {
      id: 'missed_event',
      title: 'Appointment',
      description: null,
      status: 'missed',
      startAt: new Date('2026-12-20T04:00:00.000Z'),
      endAt: new Date('2026-12-20T05:00:00.000Z'),
      createdAt: new Date('2026-12-19T05:00:00.000Z'),
      updatedAt: new Date('2026-12-20T05:00:00.000Z'),
    };
    const endedWithoutOutcome = {
      ...pastEvent,
      id: 'ended_unmarked_event',
      status: 'scheduled',
    };
    const { service } = createService({
      pastEvents: [pastEvent, endedWithoutOutcome],
    });

    const result = await service.findAll('user_123', 0, now);

    expect(result.activity.pastEvents[0]).toMatchObject({
      id: 'missed_event',
      status: 'missed',
      date: '2026-12-20',
    });
    expect(result.activity.pastEvents[1]).toMatchObject({
      id: 'ended_unmarked_event',
      status: 'scheduled',
    });
  });

  it('rejects unsafe activity offsets', async () => {
    const { service } = createService();
    await expect(
      service.findAll('user_123', Number.MAX_SAFE_INTEGER, now),
    ).rejects.toThrow('History page is too large');
  });
});
