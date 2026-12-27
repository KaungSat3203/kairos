import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EventsService } from './events.service.js';

describe('EventsService', () => {
  let service: EventsService;
  let eventsRepository: {
    findUserTimeZone: ReturnType<typeof vi.fn>;
    createIfAvailable: ReturnType<typeof vi.fn>;
    findAll: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    updateIfAvailable: ReturnType<typeof vi.fn>;
    findScheduledByTitleAndStart: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
  };
  let tasksService: { findDueInRange: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    eventsRepository = {
      findUserTimeZone: vi.fn().mockResolvedValue('Asia/Yangon'),
      createIfAvailable: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn(),
      updateIfAvailable: vi.fn(),
      findScheduledByTitleAndStart: vi.fn(),
      cancel: vi.fn(),
    };
    tasksService = { findDueInRange: vi.fn().mockResolvedValue([]) };
    service = new EventsService(
      eventsRepository as never,
      tasksService as never,
    );
  });

  it('creates an event owned by the user after converting local times', async () => {
    const event = { id: 'event_123' };
    eventsRepository.createIfAvailable.mockResolvedValue({
      event,
      conflicts: [],
    });

    await expect(
      service.create('user_123', {
        title: '  Meeting  ',
        startAt: '2026-12-25T09:00',
        endAt: '2026-12-25T10:00',
      }),
    ).resolves.toEqual({ success: true, event });
    expect(eventsRepository.createIfAvailable).toHaveBeenCalledWith(
      'user_123',
      {
        title: 'Meeting',
        description: undefined,
        startAt: new Date('2026-12-25T02:30:00.000Z'),
        endAt: new Date('2026-12-25T03:30:00.000Z'),
      },
    );
  });

  it('rejects an end time equal to or earlier than the start time', async () => {
    await expect(
      service.create('user_123', {
        title: 'Invalid meeting',
        startAt: '2026-12-25T10:00',
        endAt: '2026-12-25T10:00',
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.create('user_123', {
        title: 'Invalid meeting',
        startAt: '2026-12-25T11:00',
        endAt: '2026-12-25T10:00',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(eventsRepository.createIfAvailable).not.toHaveBeenCalled();
  });

  it('rejects a whitespace-only title', async () => {
    await expect(
      service.create('user_123', {
        title: '   ',
        startAt: '2026-12-25T10:00',
        endAt: '2026-12-25T11:00',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(eventsRepository.findUserTimeZone).not.toHaveBeenCalled();
  });

  it('returns structured scheduling conflicts with ISO instants', async () => {
    eventsRepository.createIfAvailable.mockResolvedValue({
      event: null,
      conflicts: [
        {
          id: 'existing',
          title: 'Team meeting',
          startAt: new Date('2026-12-25T02:30:00.000Z'),
          endAt: new Date('2026-12-25T03:30:00.000Z'),
        },
      ],
    });

    await expect(
      service.create('user_123', {
        title: 'Client meeting',
        startAt: '2026-12-25T09:30',
        endAt: '2026-12-25T10:30',
      }),
    ).resolves.toEqual({
      success: false,
      code: 'SCHEDULE_CONFLICT',
      message: 'This time overlaps with an existing event.',
      conflicts: [
        {
          id: 'existing',
          title: 'Team meeting',
          startAt: '2026-12-25T02:30:00.000Z',
          endAt: '2026-12-25T03:30:00.000Z',
        },
      ],
    });
  });

  it('does not expose events outside the authenticated owner scope', async () => {
    eventsRepository.findById.mockResolvedValue(null);

    await expect(
      service.findById('user_123', 'event_from_other_user'),
    ).rejects.toThrow(NotFoundException);
    expect(eventsRepository.findById).toHaveBeenCalledWith(
      'user_123',
      'event_from_other_user',
    );
  });

  it('updates only the owner event and preserves unchanged instants', async () => {
    const current = {
      id: 'event_123',
      userId: 'user_123',
      status: 'scheduled',
      title: 'Meeting',
      description: null,
      startAt: new Date('2026-12-25T02:30:00.000Z'),
      endAt: new Date('2026-12-25T03:30:00.000Z'),
    };
    const updated = { ...current, title: 'Updated meeting' };
    eventsRepository.findById.mockResolvedValue(current);
    eventsRepository.updateIfAvailable.mockResolvedValue({
      event: updated,
      conflicts: [],
    });

    await expect(
      service.update('user_123', 'event_123', { title: 'Updated meeting' }),
    ).resolves.toEqual({ success: true, event: updated });
    expect(eventsRepository.updateIfAvailable).toHaveBeenCalledWith(
      'user_123',
      'event_123',
      {
        title: 'Updated meeting',
        description: null,
        startAt: current.startAt,
        endAt: current.endAt,
      },
    );
  });

  it('cancels the event through the owner-scoped repository', async () => {
    const cancelled = { id: 'event_123', status: 'cancelled' };
    eventsRepository.findById.mockResolvedValue({
      id: 'event_123',
      status: 'scheduled',
    });
    eventsRepository.cancel.mockResolvedValue(cancelled);

    await expect(service.cancel('user_123', 'event_123')).resolves.toBe(
      cancelled,
    );
    expect(eventsRepository.cancel).toHaveBeenCalledWith(
      'user_123',
      'event_123',
    );
  });

  it('cancels an event by its owner-scoped title and local start time', async () => {
    const event = {
      id: 'event_123',
      title: 'Planning session',
      status: 'scheduled',
    };
    const cancelled = { ...event, status: 'cancelled' };
    eventsRepository.findScheduledByTitleAndStart.mockResolvedValue(event);
    eventsRepository.findById.mockResolvedValue(event);
    eventsRepository.cancel.mockResolvedValue(cancelled);

    await expect(
      service.cancelByReference(
        'user_123',
        'Planning session',
        '2026-12-30T09:00',
      ),
    ).resolves.toEqual(cancelled);
    expect(eventsRepository.findScheduledByTitleAndStart).toHaveBeenCalledWith(
      'user_123',
      'Planning session',
      new Date('2026-12-30T02:30:00.000Z'),
    );
    expect(eventsRepository.cancel).toHaveBeenCalledWith(
      'user_123',
      'event_123',
    );
  });

  it('only records completed or missed outcomes after the event has ended', async () => {
    const current = {
      id: 'event_123',
      status: 'scheduled',
      title: 'Meeting',
      description: null,
      startAt: new Date(Date.now() - 3_600_000),
      endAt: new Date(Date.now() - 1_000),
    };
    eventsRepository.findById.mockResolvedValue(current);
    eventsRepository.updateIfAvailable.mockResolvedValue({
      event: { ...current, status: 'missed' },
      conflicts: [],
    });

    await expect(
      service.update('user_123', 'event_123', { status: 'missed' }),
    ).resolves.toMatchObject({
      success: true,
      event: { status: 'missed' },
    });

    eventsRepository.findById.mockResolvedValue({
      ...current,
      endAt: new Date(Date.now() + 60_000),
    });
    await expect(
      service.update('user_123', 'event_123', { status: 'completed' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects event status transitions from terminal outcomes', async () => {
    eventsRepository.findById.mockResolvedValue({
      id: 'event_123',
      status: 'cancelled',
      endAt: new Date(Date.now() - 1_000),
    });

    await expect(
      service.update('user_123', 'event_123', { status: 'completed' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('retrieves only scheduled events for the requested owner', async () => {
    const scheduledEvents = [{ id: 'event_123', status: 'scheduled' }];
    eventsRepository.findAll.mockResolvedValue(scheduledEvents);

    await expect(service.findScheduled('user_123')).resolves.toBe(
      scheduledEvents,
    );
    expect(eventsRepository.findAll).toHaveBeenCalledWith(
      'user_123',
      undefined,
      true,
    );
  });

  it('returns scheduled events and task deadlines separately', async () => {
    const events = [{ id: 'event_123' }];
    const tasks = [{ id: 'task_123' }];
    eventsRepository.findAll.mockResolvedValue(events);
    tasksService.findDueInRange.mockResolvedValue(tasks);

    await expect(
      service.getSchedule('user_123', {
        startDate: '2026-12-25',
        endDate: '2026-12-25',
      }),
    ).resolves.toEqual({
      timeZone: 'Asia/Yangon',
      events,
      tasks,
    });
    expect(eventsRepository.findAll).toHaveBeenCalledWith(
      'user_123',
      {
        startAt: new Date('2026-12-24T17:30:00.000Z'),
        endAt: new Date('2026-12-25T17:30:00.000Z'),
      },
      true,
    );
    expect(tasksService.findDueInRange).toHaveBeenCalledWith(
      'user_123',
      '2026-12-25',
      '2026-12-25',
    );
  });
});
