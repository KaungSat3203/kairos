import { PlannedService } from './planned.service.js';

describe('PlannedService', () => {
  it('aggregates owner-scoped tasks and scheduled events in chronological order', async () => {
    const tasks = [
      {
        id: 'undated_task',
        title: 'Unscheduled task',
        description: null,
        completed: false,
        priority: 'medium' as const,
        dueDate: null,
        createdAt: new Date('2026-12-24T05:00:00.000Z'),
        updatedAt: new Date('2026-12-24T05:00:00.000Z'),
      },
      {
        id: 'dated_task',
        title: 'Deadline',
        description: 'Finish the draft',
        completed: false,
        priority: 'high' as const,
        dueDate: '2026-12-25',
        createdAt: new Date('2026-12-24T04:00:00.000Z'),
        updatedAt: new Date('2026-12-24T04:00:00.000Z'),
      },
    ];
    const events = [
      {
        id: 'later_event',
        title: 'Afternoon meeting',
        description: null,
        status: 'scheduled' as const,
        startAt: new Date('2026-12-25T09:00:00.000Z'),
        endAt: new Date('2026-12-25T10:00:00.000Z'),
        createdAt: new Date('2026-12-20T05:00:00.000Z'),
        updatedAt: new Date('2026-12-20T05:00:00.000Z'),
      },
      {
        id: 'early_event',
        title: 'Morning call',
        description: 'Call with the team',
        status: 'scheduled' as const,
        startAt: new Date('2026-12-25T01:00:00.000Z'),
        endAt: new Date('2026-12-25T02:00:00.000Z'),
        createdAt: new Date('2026-12-20T06:00:00.000Z'),
        updatedAt: new Date('2026-12-20T06:00:00.000Z'),
      },
    ];
    const tasksService = {
      findAllForPlanned: vi.fn().mockResolvedValue(tasks),
    };
    const eventsService = {
      findScheduled: vi.fn().mockResolvedValue(events),
      getUserTimeZone: vi.fn().mockResolvedValue('Asia/Yangon'),
    };
    const service = new PlannedService(
      tasksService as never,
      eventsService as never,
    );

    const result = await service.findAll('user_123');

    expect(tasksService.findAllForPlanned).toHaveBeenCalledWith('user_123');
    expect(eventsService.findScheduled).toHaveBeenCalledWith('user_123');
    expect(eventsService.getUserTimeZone).toHaveBeenCalledWith('user_123');
    expect(result.timeZone).toBe('Asia/Yangon');
    expect(result.items.map(({ type, id }) => `${type}:${id}`)).toEqual([
      'task:dated_task',
      'event:early_event',
      'event:later_event',
      'task:undated_task',
    ]);
    expect(result.items[0]).toMatchObject({
      type: 'task',
      dueDate: '2026-12-25',
      date: '2026-12-25',
      sortAt: '2026-12-24T17:30:00.000Z',
      priority: 'high',
    });
    expect(result.items[1]).toMatchObject({
      type: 'event',
      date: '2026-12-25',
      sortAt: '2026-12-25T01:00:00.000Z',
      startAt: '2026-12-25T01:00:00.000Z',
      endAt: '2026-12-25T02:00:00.000Z',
      status: 'scheduled',
    });
    expect(result.items[3]).toMatchObject({
      type: 'task',
      date: null,
      sortAt: null,
      dueDate: null,
    });
  });

  it('keeps task and event data owner-scoped through their existing services', async () => {
    const tasksService = {
      findAllForPlanned: vi.fn().mockResolvedValue([]),
    };
    const eventsService = {
      findScheduled: vi.fn().mockResolvedValue([]),
      getUserTimeZone: vi.fn().mockResolvedValue('UTC'),
    };
    const service = new PlannedService(
      tasksService as never,
      eventsService as never,
    );

    await service.findAll('authenticated_user');

    expect(tasksService.findAllForPlanned).toHaveBeenCalledWith(
      'authenticated_user',
    );
    expect(eventsService.findScheduled).toHaveBeenCalledWith(
      'authenticated_user',
    );
  });

  it('does not include cancelled events because it uses the scheduled-events service query', async () => {
    const tasksService = { findAllForPlanned: vi.fn().mockResolvedValue([]) };
    const eventsService = {
      findScheduled: vi.fn().mockResolvedValue([]),
      getUserTimeZone: vi.fn().mockResolvedValue('UTC'),
    };
    const service = new PlannedService(
      tasksService as never,
      eventsService as never,
    );

    await service.findAll('user_123');

    expect(eventsService.findScheduled).toHaveBeenCalledWith('user_123');
  });
});
