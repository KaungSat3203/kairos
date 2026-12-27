import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { TasksRepository } from './tasks.repository.js';

describe('TasksRepository', () => {
  const userId = 'user_123';
  let repository: TasksRepository;
  let prisma: {
    task: {
      create: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(async () => {
    prisma = {
      task: {
        create: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        count: vi.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksRepository,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    repository = module.get<TasksRepository>(TasksRepository);
  });

  it('creates a task and converts a calendar due date for Prisma', async () => {
    prisma.task.create.mockResolvedValue({
      id: 'task_123',
      title: 'Read a book',
      description: null,
      completed: false,
      priority: 'high',
      dueDate: new Date('2026-12-31T00:00:00.000Z'),
      dueTime: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    await expect(
      repository.create(userId, {
        title: 'Read a book',
        priority: 'high',
        dueDate: '2026-12-31',
        dueTime: undefined,
      }),
    ).resolves.toMatchObject({ dueDate: '2026-12-31' });

    expect(prisma.task.create).toHaveBeenCalledWith({
      data: {
        userId,
        title: 'Read a book',
        description: undefined,
        priority: 'high',
        dueDate: new Date('2026-12-31T00:00:00.000Z'),
        dueTime: undefined,
      },
    });
  });

  it('returns the original AI-created task when an idempotency key is retried', async () => {
    const existing = {
      id: 'task_123',
      title: 'Send the proposal',
      description: null,
      completed: false,
      priority: 'medium',
      dueDate: null,
      dueTime: null,
      aiIdempotencyKey: 'stable-key',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    prisma.task.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Duplicate key', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    prisma.task.findUnique.mockResolvedValue(existing);

    await expect(
      repository.create(userId, { title: 'Send the proposal' }, 'stable-key'),
    ).resolves.toMatchObject({ id: existing.id, title: existing.title });
    expect(prisma.task.findUnique).toHaveBeenCalledWith({
      where: { aiIdempotencyKey: 'stable-key' },
    });
    expect(prisma.task.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId,
        aiIdempotencyKey: 'stable-key',
      }),
    });
  });

  it('stores and serializes due times without shifting the wall-clock value', async () => {
    prisma.task.create.mockResolvedValue({
      id: 'task_123',
      title: 'Send report',
      description: null,
      completed: false,
      priority: 'medium',
      dueDate: new Date('2026-12-31T00:00:00.000Z'),
      dueTime: new Date('1970-01-01T17:05:00.000Z'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    await expect(
      repository.create(userId, {
        title: 'Send report',
        dueDate: '2026-12-31',
        dueTime: '17:05',
      }),
    ).resolves.toMatchObject({
      dueDate: '2026-12-31',
      dueTime: '17:05',
    });
    expect(prisma.task.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          dueDate: new Date('2026-12-31T00:00:00.000Z'),
          dueTime: new Date('1970-01-01T17:05:00.000Z'),
        }),
      }),
    );
  });

  it('paginates and counts tasks using the same completion filter', async () => {
    prisma.task.findMany.mockResolvedValue([
      {
        id: 'task_123',
        title: 'Read a book',
        description: null,
        completed: false,
        priority: 'medium',
        dueDate: new Date('2026-12-31T00:00:00.000Z'),
        dueTime: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    prisma.task.count.mockResolvedValue(5);

    await expect(
      repository.findAll(userId, {
        page: 2,
        limit: 2,
        completed: false,
      }),
    ).resolves.toEqual({
      data: [
        expect.objectContaining({
          id: 'task_123',
          dueDate: '2026-12-31',
        }),
      ],
      meta: {
        page: 2,
        limit: 2,
        total: 5,
        totalPages: 3,
      },
    });

    const where = { userId, completed: false };
    expect(prisma.task.findMany).toHaveBeenCalledWith({
      where,
      skip: 2,
      take: 2,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    expect(prisma.task.count).toHaveBeenCalledWith({ where });
  });

  it('retrieves all tasks for Planned without inventing due dates or changing ownership', async () => {
    const tasks = [
      {
        id: 'task_123',
        title: 'Unscheduled task',
        description: null,
        completed: false,
        priority: 'medium',
        dueDate: null,
        dueTime: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ];
    prisma.task.findMany.mockResolvedValue(tasks);

    await expect(repository.findAllForPlanned(userId)).resolves.toEqual(tasks);
    expect(prisma.task.findMany).toHaveBeenCalledWith({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  });

  it('retrieves only incomplete owner tasks for Active Plans', async () => {
    prisma.task.findMany.mockResolvedValue([]);

    await repository.findActiveForPlanned(userId);

    expect(prisma.task.findMany).toHaveBeenCalledWith({
      where: { userId, completed: false },
      orderBy: [
        { dueDate: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
  });

  it('searches task titles within the owner scope', async () => {
    prisma.task.findMany.mockResolvedValue([
      {
        id: 'task_123',
        title: 'Prepare for interview',
        description: null,
        completed: false,
        priority: 'medium',
        dueDate: null,
        dueTime: null,
        aiIdempotencyKey: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);

    await expect(
      repository.findByTitle(userId, 'Prepare for interview'),
    ).resolves.toMatchObject([{ title: 'Prepare for interview' }]);
    expect(prisma.task.findMany).toHaveBeenCalledWith({
      where: {
        userId,
        title: { contains: 'Prepare for interview', mode: 'insensitive' },
      },
      orderBy: [{ completed: 'asc' }, { updatedAt: 'desc' }, { id: 'desc' }],
    });
  });

  it('paginates completed tasks by completion timestamp and owner', async () => {
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(13);

    await expect(
      repository.findCompletedForPlanned(userId, { skip: 10, take: 10 }),
    ).resolves.toEqual({ data: [], total: 13 });
    expect(prisma.task.findMany).toHaveBeenCalledWith({
      where: { userId, completed: true },
      skip: 10,
      take: 10,
      orderBy: [
        { completedAt: { sort: 'desc', nulls: 'last' } },
        { id: 'desc' },
      ],
    });
    expect(prisma.task.count).toHaveBeenCalledWith({
      where: { userId, completed: true },
    });
  });

  it('preserves the original completion timestamp for an already-completed task', async () => {
    prisma.task.findUnique.mockResolvedValue({
      completed: true,
    });
    prisma.task.update.mockResolvedValue({
      id: 'task_123',
      completed: true,
      completedAt: new Date('2026-12-20T00:00:00.000Z'),
      dueDate: null,
    });

    await repository.update(userId, 'task_123', { completed: true });

    expect(prisma.task.findUnique).toHaveBeenCalledWith({
      where: { id: 'task_123', userId },
      select: { completed: true },
    });
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 'task_123', userId },
      data: {
        title: undefined,
        description: undefined,
        completed: true,
        priority: undefined,
        dueDate: undefined,
        dueTime: undefined,
      },
    });
  });

  it('clears the completion timestamp when reopening a completed task', async () => {
    prisma.task.findUnique.mockResolvedValue({ completed: true });
    prisma.task.update.mockResolvedValue({
      id: 'task_123',
      completed: false,
      completedAt: null,
      dueDate: null,
      dueTime: null,
    });

    await expect(
      repository.update(userId, 'task_123', { completed: false }),
    ).resolves.toMatchObject({ completed: false });
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 'task_123', userId },
      data: expect.objectContaining({
        completed: false,
        completedAt: null,
      }),
    });
  });

  it('updates and deletes tasks by ID', async () => {
    const task = {
      id: 'task_123',
      title: 'Updated task',
      description: null,
      completed: true,
      priority: 'medium',
      dueDate: null,
      dueTime: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    prisma.task.update.mockResolvedValue(task);
    prisma.task.delete.mockResolvedValue(task);

    await expect(
      repository.update(userId, 'task_123', {
        completed: true,
        dueDate: null,
      }),
    ).resolves.toMatchObject({ completed: true, dueDate: null });
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 'task_123', userId },
      data: {
        title: undefined,
        description: undefined,
        completed: true,
        completedAt: expect.any(Date),
        priority: undefined,
        dueDate: null,
        dueTime: undefined,
      },
    });

    await expect(repository.delete(userId, 'task_123')).resolves.toBe(task);
    expect(prisma.task.delete).toHaveBeenCalledWith({
      where: { id: 'task_123', userId },
    });
  });

  it('clears only a due time while retaining the date', async () => {
    const task = {
      id: 'task_123',
      dueDate: new Date('2026-12-31T00:00:00.000Z'),
      dueTime: null,
    };
    prisma.task.update.mockResolvedValue(task);

    await expect(
      repository.update(userId, 'task_123', { dueTime: null }),
    ).resolves.toMatchObject({ dueDate: '2026-12-31', dueTime: null });
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 'task_123', userId },
      data: {
        title: undefined,
        description: undefined,
        completed: undefined,
        priority: undefined,
        dueDate: undefined,
        dueTime: null,
      },
    });
  });

  it('scopes reads and mutations to the owner in Prisma queries', async () => {
    prisma.task.findUnique.mockResolvedValue(null);

    await expect(repository.findById(userId, 'other-task')).resolves.toBeNull();
    expect(prisma.task.findUnique).toHaveBeenCalledWith({
      where: { id: 'other-task', userId },
    });

    expect(prisma.task.findMany).not.toHaveBeenCalled();
  });
});
