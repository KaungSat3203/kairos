import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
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
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    await expect(
      repository.create(userId, {
        title: 'Read a book',
        priority: 'high',
        dueDate: '2026-12-31',
      }),
    ).resolves.toMatchObject({ dueDate: '2026-12-31' });

    expect(prisma.task.create).toHaveBeenCalledWith({
      data: {
        userId,
        title: 'Read a book',
        description: undefined,
        priority: 'high',
        dueDate: new Date('2026-12-31T00:00:00.000Z'),
      },
    });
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

  it('updates and deletes tasks by ID', async () => {
    const task = {
      id: 'task_123',
      title: 'Updated task',
      description: null,
      completed: true,
      priority: 'medium',
      dueDate: null,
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
        priority: undefined,
        dueDate: null,
      },
    });

    await expect(repository.delete(userId, 'task_123')).resolves.toBe(task);
    expect(prisma.task.delete).toHaveBeenCalledWith({
      where: { id: 'task_123', userId },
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
