import { Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { dateToLocalDateTime } from '../events/time-zone.js';
import { AiToolRegistry } from './ai-tool.registry.js';

function createTask(
  title: string,
  fields: Partial<Record<string, unknown>> = {},
) {
  return {
    id: `internal-${title}`,
    title,
    description: null,
    completed: false,
    priority: 'medium',
    dueDate: null,
    dueTime: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    completedAt: null,
    ...fields,
  };
}

function makeEventsService() {
  return {
    create: vi.fn(),
    findAll: vi.fn().mockResolvedValue([]),
    findScheduledByReference: vi.fn(),
    updateByReference: vi.fn(),
    cancelByReference: vi.fn(),
    getSchedule: vi.fn().mockResolvedValue({
      timeZone: 'UTC',
      events: [],
      tasks: [],
    }),
    getUserTimeZone: vi.fn().mockResolvedValue('UTC'),
  };
}

function makeConversationsRepository() {
  return {
    findPendingTaskDeletion: vi.fn().mockResolvedValue(null),
    setPendingTaskDeletion: vi.fn().mockResolvedValue({}),
    clearPendingTaskDeletion: vi.fn().mockResolvedValue({ count: 1 }),
  };
}

function makeRegistry({
  tasks = [],
  eventsService = makeEventsService(),
  conversationsRepository = makeConversationsRepository(),
}: {
  tasks?: ReturnType<typeof createTask>[];
  eventsService?: ReturnType<typeof makeEventsService>;
  conversationsRepository?: ReturnType<typeof makeConversationsRepository>;
} = {}) {
  const tasksService = {
    findAll: vi.fn().mockResolvedValue({
      data: tasks,
      meta: { page: 1, limit: 20, total: tasks.length, totalPages: 1 },
    }),
    findByTitle: vi
      .fn()
      .mockImplementation(async (_userId, title: string) =>
        tasks.filter((task) =>
          task.title.toLocaleLowerCase().includes(title.toLocaleLowerCase()),
        ),
      ),
    create: vi
      .fn()
      .mockImplementation(async (_userId, data) =>
        createTask(data.title, data),
      ),
    update: vi.fn().mockImplementation(async (_userId, id, patch) => ({
      ...tasks.find((task) => task.id === id),
      ...patch,
    })),
    remove: vi.fn(),
  };
  return {
    registry: new AiToolRegistry(
      tasksService as never,
      eventsService as never,
      conversationsRepository as never,
    ),
    tasksService,
    eventsService,
    conversationsRepository,
  };
}

const userId = 'user_123';
const context = {
  conversationId: 'conversation_123',
  userMessage: 'Delete Prepare for interview.',
  clientMessageId: 'client-message-123',
};

describe('AiToolRegistry', () => {
  it('does not expose ID arguments in task or event tool definitions', () => {
    const { registry } = makeRegistry();
    const definitions = registry.definitions();

    expect(definitions.map(({ name }) => name)).toContain('delete_task');
    for (const definition of definitions) {
      expect(definition.parameters.properties).not.toHaveProperty('id');
    }
    const deleteTask = definitions.find(({ name }) => name === 'delete_task');
    expect(deleteTask?.parameters.required).toEqual(['taskTitle']);
    expect(deleteTask?.parameters.properties).not.toHaveProperty('approved');
  });

  it('creates a future task without returning its internal ID', async () => {
    const { registry, tasksService } = makeRegistry();
    const dueDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const result = await registry.execute(
      'create_task',
      JSON.stringify({
        title: '  Prepare for interview  ',
        dueDate,
        approved: true,
      }),
      userId,
      context,
    );

    expect(result).toEqual({
      success: true,
      data: expect.objectContaining({
        title: 'Prepare for interview',
        dueDate,
      }),
    });
    expect(JSON.stringify(result)).not.toContain('internal-');
    expect(tasksService.create).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({ title: 'Prepare for interview', dueDate }),
      expect.any(String),
    );
  });

  it('allows a date-only task deadline for the current local day', async () => {
    const { registry, tasksService } = makeRegistry();
    const today = dateToLocalDateTime(new Date(), 'UTC').slice(0, 10);

    const result = await registry.execute(
      'create_task',
      JSON.stringify({ title: 'Finish today', dueDate: today, approved: true }),
      userId,
      context,
    );

    expect(result).toMatchObject({ success: true });
    expect(tasksService.create).toHaveBeenCalledOnce();
  });

  it('rejects past and invalid task deadlines before creating a task', async () => {
    const { registry, tasksService } = makeRegistry();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const pastResult = await registry.execute(
      'create_task',
      JSON.stringify({
        title: 'Past deadline',
        dueDate: yesterday,
        approved: true,
      }),
      userId,
      context,
    );
    const invalidResult = await registry.execute(
      'create_task',
      JSON.stringify({
        title: 'Invalid date',
        dueDate: '2026-02-30',
        approved: true,
      }),
      userId,
      context,
    );

    expect(pastResult).toMatchObject({
      success: false,
      error: { code: 'INVALID_DATE' },
    });
    expect(invalidResult).toMatchObject({
      success: false,
      error: { code: 'INVALID_DATE' },
    });
    expect(tasksService.create).not.toHaveBeenCalled();
  });

  it('rejects a past full task deadline, while a future timed deadline succeeds', async () => {
    const { registry, tasksService } = makeRegistry();
    const now = new Date();
    const currentLocal = dateToLocalDateTime(now, 'UTC');
    const pastDateTime = dateToLocalDateTime(
      new Date(now.getTime() - 60 * 60 * 1000),
      'UTC',
    );
    const futureDateTime = dateToLocalDateTime(
      new Date(now.getTime() + 60 * 60 * 1000),
      'UTC',
    );

    const pastResult = await registry.execute(
      'create_task',
      JSON.stringify({
        title: 'Past timed task',
        dueDate: pastDateTime.slice(0, 10),
        dueTime: pastDateTime.slice(11),
        approved: true,
      }),
      userId,
      context,
    );
    const futureResult = await registry.execute(
      'create_task',
      JSON.stringify({
        title: 'Future timed task',
        dueDate: futureDateTime.slice(0, 10),
        dueTime: futureDateTime.slice(11),
        approved: true,
      }),
      userId,
      context,
    );

    expect(pastResult).toMatchObject({
      success: false,
      error: { code: 'INVALID_DATE' },
    });
    expect(futureResult).toMatchObject({ success: true });
    expect(tasksService.create).toHaveBeenCalledOnce();
    expect(currentLocal).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('rejects a past event before calling the create service', async () => {
    const eventsService = makeEventsService();
    const { registry } = makeRegistry({ eventsService });
    const startAt = dateToLocalDateTime(
      new Date(Date.now() - 60 * 60 * 1000),
      'UTC',
    );
    const endAt = dateToLocalDateTime(
      new Date(Date.now() - 30 * 60 * 1000),
      'UTC',
    );

    const result = await registry.execute(
      'create_event',
      JSON.stringify({
        title: 'Past appointment',
        startAt,
        endAt,
        approved: true,
      }),
      userId,
    );

    expect(result).toMatchObject({
      success: false,
      error: { code: 'INVALID_DATE' },
    });
    expect(eventsService.create).not.toHaveBeenCalled();
  });

  it('returns a date validation error for malformed event times', async () => {
    const eventsService = makeEventsService();
    const { registry } = makeRegistry({ eventsService });

    const result = await registry.execute(
      'create_event',
      JSON.stringify({
        title: 'Planning session',
        startAt: '2026-02-30T09:00',
        endAt: '2026-02-30T10:00',
        approved: true,
      }),
      userId,
    );

    expect(result).toMatchObject({
      success: false,
      error: { code: 'INVALID_DATE' },
    });
    expect(eventsService.create).not.toHaveBeenCalled();
  });

  it('returns structured errors for malformed arguments and unexpected failures', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { registry, tasksService } = makeRegistry();
    tasksService.findAll.mockRejectedValue(new Error('private db detail'));

    await expect(
      registry.execute('create_task', '{bad json', userId),
    ).resolves.toMatchObject({
      success: false,
      error: { code: 'INVALID_ARGUMENTS' },
    });
    const result = await registry.execute('get_tasks', '{}', userId);

    expect(result).toEqual({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'The request could not be completed due to an internal error.',
      },
    });
    expect(JSON.stringify(result)).not.toContain('private db detail');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('resolves a unique task by name and scopes lookup to the authenticated user', async () => {
    const task = createTask('Prepare for interview');
    const { registry, tasksService } = makeRegistry({ tasks: [task] });
    tasksService.remove.mockResolvedValue(undefined);
    const initial = await registry.execute(
      'delete_task',
      JSON.stringify({ taskTitle: task.title }),
      userId,
      context,
    );

    expect(initial).toMatchObject({
      success: false,
      error: { code: 'CONFIRMATION_REQUIRED' },
    });
    expect(tasksService.findByTitle).toHaveBeenCalledWith(userId, task.title);
    expect(tasksService.remove).not.toHaveBeenCalled();

    const { conversationsRepository } = makeRegistry({ tasks: [task] });
    conversationsRepository.findPendingTaskDeletion.mockResolvedValue({
      pendingTaskDeletionId: task.id,
      pendingTaskDeletionExpiresAt: new Date(Date.now() + 60_000),
    });
    const confirmationRegistry = new AiToolRegistry(
      tasksService as never,
      makeEventsService() as never,
      conversationsRepository as never,
    );
    const confirmed = await confirmationRegistry.execute(
      'delete_task',
      JSON.stringify({ taskTitle: task.title }),
      userId,
      { ...context, userMessage: 'Yes.' },
    );

    expect(confirmed).toEqual({
      success: true,
      data: { title: task.title },
    });
    expect(tasksService.remove).toHaveBeenCalledWith(userId, task.id);
    expect(
      conversationsRepository.clearPendingTaskDeletion,
    ).toHaveBeenCalledWith(userId, context.conversationId);
    expect(JSON.stringify(confirmed)).not.toContain(task.id);
  });

  it('asks for clarification when task titles are ambiguous', async () => {
    const { registry, tasksService } = makeRegistry({
      tasks: [
        createTask('Prepare for interview'),
        createTask('Prepare for interview follow-up'),
      ],
    });

    const result = await registry.execute(
      'delete_task',
      JSON.stringify({ taskTitle: 'Prepare for interview' }),
      userId,
      context,
    );

    expect(result).toMatchObject({
      success: false,
      error: {
        code: 'AMBIGUOUS_TASK',
        details: {
          matches: [
            { title: 'Prepare for interview' },
            { title: 'Prepare for interview follow-up' },
          ],
        },
      },
    });
    expect(tasksService.remove).not.toHaveBeenCalled();
  });

  it('returns a clear not-found error and rejects IDs as task references', async () => {
    const { registry, tasksService } = makeRegistry();
    const missing = await registry.execute(
      'delete_task',
      JSON.stringify({ taskTitle: 'Missing task' }),
      userId,
      context,
    );
    const idArgument = await registry.execute(
      'delete_task',
      JSON.stringify({ id: 'task_from_another_user' }),
      userId,
      context,
    );

    expect(missing).toMatchObject({
      success: false,
      error: { code: 'NOT_FOUND', message: 'No matching task was found.' },
    });
    expect(idArgument).toMatchObject({
      success: false,
      error: { code: 'INVALID_ARGUMENTS' },
    });
    expect(tasksService.remove).not.toHaveBeenCalled();
  });

  it('does not allow a confirmation for one task to delete a different task', async () => {
    const taskA = createTask('First task');
    const taskB = createTask('Second task');
    const { registry, tasksService, conversationsRepository } = makeRegistry({
      tasks: [taskA, taskB],
    });
    conversationsRepository.findPendingTaskDeletion.mockResolvedValue({
      pendingTaskDeletionId: taskA.id,
      pendingTaskDeletionExpiresAt: new Date(Date.now() + 60_000),
    });

    const result = await registry.execute(
      'delete_task',
      JSON.stringify({ taskTitle: taskB.title }),
      userId,
      { ...context, userMessage: 'Yes.' },
    );

    expect(result).toMatchObject({
      success: false,
      error: { code: 'CONFIRMATION_MISMATCH' },
    });
    expect(tasksService.remove).not.toHaveBeenCalled();
  });

  it('uses the request key to make repeated task creation idempotent', async () => {
    const { registry, tasksService } = makeRegistry();
    const args = JSON.stringify({
      title: 'Send the proposal',
      approved: true,
    });

    await registry.execute('create_task', args, userId, context);
    await registry.execute('create_task', args, userId, context);

    expect(tasksService.create).toHaveBeenCalledTimes(2);
    expect(tasksService.create.mock.calls[0]?.[2]).toBe(
      tasksService.create.mock.calls[1]?.[2],
    );
  });

  it('keeps task IDs out of task list results provided to the model', async () => {
    const task = createTask('Prepare for interview');
    const { registry } = makeRegistry({ tasks: [task] });

    const result = await registry.execute(
      'get_tasks',
      JSON.stringify({}),
      userId,
    );

    expect(JSON.stringify(result)).not.toContain(task.id);
    expect(result).toMatchObject({
      success: true,
      data: { tasks: [{ title: task.title }] },
    });
  });

  it('handles event mutations by title and local start time without exposing IDs', async () => {
    const eventsService = makeEventsService();
    const startAt = dateToLocalDateTime(
      new Date(Date.now() + 60 * 60 * 1000),
      'UTC',
    );
    const event = {
      id: 'internal-event-id',
      title: 'Planning session',
      description: null,
      startAt: new Date(Date.now() + 60 * 60 * 1000),
      endAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
      status: 'scheduled',
    };
    eventsService.cancelByReference.mockResolvedValue(event);
    const { registry } = makeRegistry({ eventsService });

    const result = await registry.execute(
      'cancel_event',
      JSON.stringify({
        eventTitle: event.title,
        originalStartAt: startAt,
        approved: true,
      }),
      userId,
    );

    expect(eventsService.cancelByReference).toHaveBeenCalledWith(
      userId,
      event.title,
      startAt,
    );
    expect(JSON.stringify(result)).not.toContain(event.id);
  });

  it('logs only safe metadata for Prisma errors and returns a structured failure', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const eventsService = makeEventsService();
    eventsService.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(
        'postgres://private-user:private-password@db.example/app',
        { code: 'P2010', clientVersion: 'test' },
      ),
    );
    const { registry } = makeRegistry({ eventsService });
    const startAt = dateToLocalDateTime(
      new Date(Date.now() + 60 * 60 * 1000),
      'UTC',
    );
    const endAt = dateToLocalDateTime(
      new Date(Date.now() + 2 * 60 * 60 * 1000),
      'UTC',
    );

    const result = await registry.execute(
      'create_event',
      JSON.stringify({
        title: 'Planning session',
        startAt,
        endAt,
        approved: true,
      }),
      userId,
    );

    expect(result).toMatchObject({
      success: false,
      error: { code: 'INTERNAL_ERROR' },
    });
    expect(JSON.stringify(result)).not.toContain('private-password');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private-password');
    warn.mockRestore();
  });
});
