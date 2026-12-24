import { BadRequestException, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AiToolRegistry } from './ai-tool.registry.js';

function makeEventsService() {
  return {
    create: vi.fn(),
    findAll: vi.fn(),
    update: vi.fn(),
    updateByReference: vi.fn(),
    cancel: vi.fn(),
    getSchedule: vi.fn(),
  };
}

function makeRegistry(
  tasksService: object,
  eventsService = makeEventsService(),
) {
  return new AiToolRegistry(tasksService as never, eventsService as never);
}

describe('AiToolRegistry', () => {
  it('logs successful and failed tool executions without arguments', async () => {
    const logSpy = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const registry = makeRegistry({
      findAll: vi.fn().mockResolvedValue({ data: [], meta: {} }),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    });

    await registry.execute(
      'get_tasks',
      JSON.stringify({ page: 1, limit: 20 }),
      'user_123',
    );
    await expect(
      registry.execute('unknown_tool', '{}', 'user_123'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(logSpy).toHaveBeenCalledWith(
      'AI tool execution completed',
      expect.objectContaining({
        event: 'ai_tool_execution',
        success: true,
        toolName: 'get_tasks',
        userId: 'user_123',
      }),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      'AI tool execution failed',
      expect.objectContaining({
        event: 'ai_tool_execution',
        success: false,
        toolName: 'unknown_tool',
        userId: 'user_123',
        errorCode: '400',
      }),
    );

    logSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('logs sanitized Prisma diagnostics in development without assuming every error is Prisma', async () => {
    const warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const eventsService = makeEventsService();
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Database failure for user@example.com, token=hidden postgres://dbuser:dbpass@db.example/app',
      {
        code: 'P2010',
        clientVersion: 'test',
        meta: {
          modelName: 'Event',
          params: ['private event text'],
          driverAdapterError: { cause: { originalMessage: 'invalid query' } },
        },
      },
    );
    eventsService.create.mockRejectedValue(prismaError);
    const registry = makeRegistry({}, eventsService);
    vi.stubEnv('NODE_ENV', 'development');

    try {
      await expect(
        registry.execute(
          'create_event',
          JSON.stringify({
            title: 'Private event',
            startAt: '2026-12-25T10:00',
            endAt: '2026-12-25T11:00',
            approved: true,
          }),
          'user_123',
        ),
      ).rejects.toBe(prismaError);

      expect(warnSpy).toHaveBeenCalledWith(
        'AI tool execution failed',
        expect.objectContaining({
          errorCode: 'P2010',
          prismaCode: 'P2010',
          prismaMessage: expect.stringContaining('[REDACTED_EMAIL]'),
          prismaMeta: expect.objectContaining({ modelName: 'Event' }),
          prismaStack: expect.stringContaining('PrismaClientKnownRequestError'),
        }),
      );
      const logPayload = JSON.stringify(warnSpy.mock.calls);
      expect(logPayload).not.toContain('private event text');
      expect(logPayload).not.toContain('hidden');
      expect(logPayload).not.toContain('dbpass');
      expect(logPayload).not.toContain('user@example.com');
    } finally {
      vi.unstubAllEnvs();
      warnSpy.mockRestore();
    }
  });

  it('does not attach Prisma diagnostics to non-Prisma errors', async () => {
    const warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const eventsService = makeEventsService();
    eventsService.create.mockRejectedValue(new Error('Unexpected failure'));
    const registry = makeRegistry({}, eventsService);

    await expect(
      registry.execute(
        'create_event',
        JSON.stringify({
          title: 'Meeting',
          startAt: '2026-12-25T10:00',
          endAt: '2026-12-25T11:00',
          approved: true,
        }),
        'user_123',
      ),
    ).rejects.toThrow('Unexpected failure');

    expect(warnSpy).toHaveBeenCalledWith(
      'AI tool execution failed',
      expect.objectContaining({ errorCode: 'Error' }),
    );
    expect(warnSpy.mock.calls[0][1]).not.toHaveProperty('prismaCode');
    expect(warnSpy.mock.calls[0][1]).not.toHaveProperty('prismaMessage');
    warnSpy.mockRestore();
  });

  it('registers existing task tools and the event scheduling tools', () => {
    const tasksService = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
    };
    const registry = makeRegistry(tasksService);

    expect(registry.definitions().map((tool) => tool.name)).toEqual([
      'get_tasks',
      'get_task',
      'create_task',
      'update_task',
      'complete_task',
      'create_event',
      'get_events',
      'update_event',
      'cancel_event',
      'check_schedule',
    ]);
  });

  it('executes get_tasks through the owner-scoped task service', async () => {
    const tasksService = {
      findAll: vi.fn().mockResolvedValue({ data: [], meta: {} }),
      findById: vi.fn(),
    };
    const registry = makeRegistry(tasksService);

    await expect(
      registry.execute(
        'get_tasks',
        JSON.stringify({ page: 2, limit: 5, completed: false }),
        'user_123',
      ),
    ).resolves.toEqual({ data: [], meta: {} });
    expect(tasksService.findAll).toHaveBeenCalledWith('user_123', {
      page: 2,
      limit: 5,
      completed: false,
    });
  });

  it('rejects invalid and unknown tool arguments', async () => {
    const registry = makeRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
    });

    await expect(
      registry.execute('get_task', JSON.stringify({ id: '' }), 'user_123'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      registry.execute('unknown_tool', '{}', 'user_123'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a task through the owner-scoped task service', async () => {
    const task = {
      id: 'task_123',
      title: 'Study NestJS',
      priority: 'high',
      dueDate: '2026-12-31',
    };
    const tasksService = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn().mockResolvedValue(task),
    };
    const registry = makeRegistry(tasksService);

    await expect(
      registry.execute(
        'create_task',
        JSON.stringify({
          title: '  Study NestJS  ',
          approved: true,
          description: 'Complete the module',
          priority: 'high',
          dueDate: '2026-12-31',
        }),
        'user_123',
      ),
    ).resolves.toBe(task);
    expect(tasksService.create).toHaveBeenCalledWith('user_123', {
      title: 'Study NestJS',
      description: 'Complete the module',
      priority: 'high',
      dueDate: '2026-12-31',
    });
  });

  it('rejects invalid create_task fields and calendar dates', async () => {
    const registry = makeRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
    });

    await expect(
      registry.execute(
        'create_task',
        JSON.stringify({ title: 'Invalid', priority: 'urgent' }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      registry.execute(
        'create_task',
        JSON.stringify({ title: 'Invalid', dueDate: '2026-02-30' }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates a task with validated partial fields', async () => {
    const task = {
      id: 'task_123',
      title: 'Updated title',
      description: null,
      completed: true,
      priority: 'high',
      dueDate: null,
    };
    const tasksService = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue(task),
    };
    const registry = makeRegistry(tasksService);

    await expect(
      registry.execute(
        'update_task',
        JSON.stringify({
          id: 'task_123',
          approved: true,
          title: '  Updated title  ',
          description: null,
          completed: true,
          priority: 'high',
          dueDate: null,
        }),
        'user_123',
      ),
    ).resolves.toBe(task);
    expect(tasksService.update).toHaveBeenCalledWith('user_123', 'task_123', {
      title: 'Updated title',
      description: null,
      completed: true,
      priority: 'high',
      dueDate: null,
    });
  });

  it('rejects empty and invalid update_task patches', async () => {
    const registry = makeRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    });

    await expect(
      registry.execute(
        'update_task',
        JSON.stringify({ id: 'task_123' }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      registry.execute(
        'update_task',
        JSON.stringify({ id: 'task_123', completed: 'yes' }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('completes a task through the owner-scoped update service', async () => {
    const task = {
      id: 'task_123',
      title: 'Study NestJS',
      completed: true,
    };
    const tasksService = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue(task),
    };
    const registry = makeRegistry(tasksService);

    await expect(
      registry.execute(
        'complete_task',
        JSON.stringify({ id: 'task_123', approved: true }),
        'user_123',
      ),
    ).resolves.toBe(task);
    expect(tasksService.update).toHaveBeenCalledWith('user_123', 'task_123', {
      completed: true,
    });
  });

  it('rejects missing or extra complete_task arguments', async () => {
    const registry = makeRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    });

    await expect(
      registry.execute('complete_task', '{}', 'user_123'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      registry.execute(
        'complete_task',
        JSON.stringify({
          id: 'task_123',
          approved: true,
          completed: false,
        }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires explicit approval for write tools', async () => {
    const registry = makeRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    });

    await expect(
      registry.execute(
        'create_task',
        JSON.stringify({ title: 'Study NestJS' }),
        'user_123',
      ),
    ).rejects.toThrow('Task creation requires explicit approval');
    await expect(
      registry.execute(
        'update_task',
        JSON.stringify({ id: 'task_123', title: 'Updated' }),
        'user_123',
      ),
    ).rejects.toThrow('Task update requires explicit approval');
    await expect(
      registry.execute(
        'complete_task',
        JSON.stringify({ id: 'task_123' }),
        'user_123',
      ),
    ).rejects.toThrow('Task completion requires explicit approval');
  });

  it('creates events only after approval and forwards local datetime values', async () => {
    const event = { id: 'event_123' };
    const eventsService = makeEventsService();
    eventsService.create.mockResolvedValue(event);
    const registry = makeRegistry({}, eventsService);

    await expect(
      registry.execute(
        'create_event',
        JSON.stringify({
          title: '  Meeting with John  ',
          description: 'Project discussion',
          startAt: '2026-12-25T15:00',
          endAt: '2026-12-25T16:00',
          approved: true,
        }),
        'user_123',
      ),
    ).resolves.toBe(event);
    expect(eventsService.create).toHaveBeenCalledWith('user_123', {
      title: 'Meeting with John',
      description: 'Project discussion',
      startAt: '2026-12-25T15:00',
      endAt: '2026-12-25T16:00',
    });

    await expect(
      registry.execute(
        'create_event',
        JSON.stringify({
          title: 'Unconfirmed',
          startAt: '2026-12-25T15:00',
          endAt: '2026-12-25T16:00',
        }),
        'user_123',
      ),
    ).rejects.toThrow('Event creation requires explicit user approval');
  });

  it('retrieves events and the unified schedule scoped to the current user', async () => {
    const eventsService = makeEventsService();
    const events = [{ id: 'event_123' }];
    const schedule = {
      events: [{ id: 'event_123' }],
      tasks: [{ id: 'task_1' }],
    };
    eventsService.findAll.mockResolvedValue(events);
    eventsService.getSchedule.mockResolvedValue(schedule);
    const registry = makeRegistry({}, eventsService);

    await expect(
      registry.execute(
        'get_events',
        JSON.stringify({ startDate: '2026-12-25', endDate: '2026-12-26' }),
        'user_123',
      ),
    ).resolves.toBe(events);
    expect(eventsService.findAll).toHaveBeenCalledWith('user_123', {
      startDate: '2026-12-25',
      endDate: '2026-12-26',
    });

    await expect(
      registry.execute(
        'check_schedule',
        JSON.stringify({ startDate: '2026-12-25', endDate: '2026-12-25' }),
        'user_123',
      ),
    ).resolves.toBe(schedule);
    expect(eventsService.getSchedule).toHaveBeenCalledWith('user_123', {
      startDate: '2026-12-25',
      endDate: '2026-12-25',
    });
  });

  it('passes scheduling conflicts through without trying another time', async () => {
    const conflict = {
      success: false,
      code: 'SCHEDULE_CONFLICT',
      conflicts: [{ id: 'event_123', title: 'Team meeting' }],
    };
    const eventsService = makeEventsService();
    eventsService.create.mockResolvedValue(conflict);
    const registry = makeRegistry({}, eventsService);

    await expect(
      registry.execute(
        'create_event',
        JSON.stringify({
          title: 'Client meeting',
          startAt: '2026-12-25T15:30',
          endAt: '2026-12-25T16:30',
          approved: true,
        }),
        'user_123',
      ),
    ).resolves.toBe(conflict);
    expect(eventsService.create).toHaveBeenCalledTimes(1);
  });

  it('updates and cancels events only with explicit approval', async () => {
    const eventsService = makeEventsService();
    const updated = { id: 'event_123', title: 'Updated meeting' };
    eventsService.update.mockResolvedValue(updated);
    const cancelled = { id: 'event_123', status: 'cancelled' };
    eventsService.cancel.mockResolvedValue(cancelled);
    const registry = makeRegistry({}, eventsService);

    await expect(
      registry.execute(
        'update_event',
        JSON.stringify({
          id: 'event_123',
          title: 'Updated meeting',
          approved: true,
        }),
        'user_123',
      ),
    ).resolves.toBe(updated);
    expect(eventsService.update).toHaveBeenCalledWith('user_123', 'event_123', {
      title: 'Updated meeting',
    });

    await expect(
      registry.execute(
        'cancel_event',
        JSON.stringify({ id: 'event_123', approved: true }),
        'user_123',
      ),
    ).resolves.toBe(cancelled);
    expect(eventsService.cancel).toHaveBeenCalledWith('user_123', 'event_123');
    await expect(
      registry.execute(
        'cancel_event',
        JSON.stringify({ id: 'event_123' }),
        'user_123',
      ),
    ).rejects.toThrow(
      'Event cancellation requires an id and explicit approval',
    );
  });
});
