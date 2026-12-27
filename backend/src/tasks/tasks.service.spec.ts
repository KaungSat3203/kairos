import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { UsersRepository } from '../auth/users.repository.js';
import { TasksRepository } from './tasks.repository.js';
import { TasksService } from './tasks.service.js';

describe('TasksService', () => {
  const userId = 'user_123';
  let service: TasksService;
  let tasksRepository: {
    create: ReturnType<typeof vi.fn>;
    findAll: ReturnType<typeof vi.fn>;
    findByTitle: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let usersRepository: { findTimeZone: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    tasksRepository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findByTitle: vi.fn(),
      findById: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };
    usersRepository = {
      findTimeZone: vi.fn().mockResolvedValue('Asia/Yangon'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: TasksRepository, useValue: tasksRepository },
        { provide: UsersRepository, useValue: usersRepository },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
  });

  it('delegates task creation to the repository', async () => {
    const data = { title: 'Read a book' };
    const task = { id: 'task_123', ...data };
    tasksRepository.create.mockResolvedValue(task);

    await expect(service.create(userId, data)).resolves.toMatchObject({
      ...task,
      isOverdue: false,
    });
    expect(tasksRepository.create).toHaveBeenCalledWith(userId, data);
  });

  it('applies default pagination and delegates completion filtering', async () => {
    const page = {
      data: [],
      meta: { page: 2, limit: 5, total: 8, totalPages: 2 },
    };
    tasksRepository.findAll.mockResolvedValue(page);

    await expect(
      service.findAll(userId, { page: 2, limit: 5, completed: false }),
    ).resolves.toMatchObject(page);
    expect(tasksRepository.findAll).toHaveBeenCalledWith(userId, {
      page: 2,
      limit: 5,
      completed: false,
    });

    tasksRepository.findAll.mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
    await service.findAll(userId, {});
    expect(tasksRepository.findAll).toHaveBeenLastCalledWith(userId, {
      page: 1,
      limit: 20,
    });
  });

  it('rejects page numbers that produce unsafe database offsets', async () => {
    await expect(
      service.findAll(userId, {
        page: Number.MAX_SAFE_INTEGER,
        limit: 100,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tasksRepository.findAll).not.toHaveBeenCalled();
  });

  it('returns a task found by ID', async () => {
    const task = {
      id: 'task_123',
      title: 'Read a book',
      description: null,
      completed: false,
      dueDate: null,
      dueTime: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    tasksRepository.findById.mockResolvedValue(task);

    await expect(service.findById(userId, task.id)).resolves.toEqual({
      ...task,
      isOverdue: false,
    });
    expect(tasksRepository.findById).toHaveBeenCalledWith(userId, task.id);
  });

  it('resolves matching task titles only inside the authenticated user scope', async () => {
    const matches = [
      { id: 'task_123', title: 'Prepare for interview' },
      { id: 'task_124', title: 'Prepare for interview follow-up' },
    ];
    tasksRepository.findByTitle.mockResolvedValue(matches);

    await expect(
      service.findByTitle(userId, 'Prepare for interview'),
    ).resolves.toEqual(matches);
    expect(tasksRepository.findByTitle).toHaveBeenCalledWith(
      userId,
      'Prepare for interview',
    );
  });

  it('throws NotFoundException when no task has that ID', async () => {
    tasksRepository.findById.mockResolvedValue(null);

    await expect(service.findById(userId, 'missing-task')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('updates the provided task fields', async () => {
    const data = { description: null, completed: true, priority: 'low' };
    const updatedTask = {
      id: 'task_123',
      title: 'Read a book',
      ...data,
    };
    tasksRepository.update.mockResolvedValue(updatedTask);

    await expect(service.update(userId, 'task_123', data)).resolves.toEqual({
      ...updatedTask,
      isOverdue: false,
    });
    expect(tasksRepository.update).toHaveBeenCalledWith(
      userId,
      'task_123',
      data,
    );
  });

  it('allows updating only the task priority', async () => {
    tasksRepository.update.mockResolvedValue({
      id: 'task_123',
      priority: 'high',
    });

    await expect(
      service.update(userId, 'task_123', { priority: 'high' }),
    ).resolves.toMatchObject({ priority: 'high' });
    expect(tasksRepository.update).toHaveBeenCalledWith(userId, 'task_123', {
      priority: 'high',
    });
  });

  it('allows setting or clearing only the due date', async () => {
    tasksRepository.findById.mockResolvedValue({
      dueDate: null,
      dueTime: null,
    });
    tasksRepository.update.mockResolvedValue({
      id: 'task_123',
      dueDate: '2026-12-31',
      dueTime: null,
    });

    await expect(
      service.update(userId, 'task_123', { dueDate: '2026-12-31' }),
    ).resolves.toMatchObject({ dueDate: '2026-12-31' });

    tasksRepository.findById.mockResolvedValue({
      dueDate: '2026-12-31',
      dueTime: '17:00',
    });
    tasksRepository.update.mockResolvedValue({
      id: 'task_123',
      dueDate: null,
      dueTime: null,
    });

    await expect(
      service.update(userId, 'task_123', { dueDate: null }),
    ).resolves.toMatchObject({ dueDate: null, dueTime: null });
    expect(tasksRepository.update).toHaveBeenLastCalledWith(
      userId,
      'task_123',
      { dueDate: null, dueTime: null },
    );
  });

  it('allows setting only a due time while retaining the stored date', async () => {
    tasksRepository.findById.mockResolvedValue({
      dueDate: '2026-12-31',
      dueTime: null,
    });
    tasksRepository.update.mockResolvedValue({
      id: 'task_123',
      dueDate: '2026-12-31',
      dueTime: '18:30',
    });

    await expect(
      service.update(userId, 'task_123', { dueTime: '18:30' }),
    ).resolves.toMatchObject({ dueDate: '2026-12-31', dueTime: '18:30' });
    expect(tasksRepository.update).toHaveBeenCalledWith(
      userId,
      'task_123',
      expect.objectContaining({ dueDate: undefined, dueTime: '18:30' }),
    );
  });

  it('validates timed deadlines in the authenticated user time zone', async () => {
    const task = {
      id: 'task_123',
      title: 'Send report',
      dueDate: '2026-12-25',
      dueTime: '17:00',
    };
    tasksRepository.create.mockResolvedValue(task);

    await expect(
      service.create(userId, {
        title: task.title,
        dueDate: task.dueDate,
        dueTime: task.dueTime,
      }),
    ).resolves.toMatchObject({ dueTime: '17:00' });
    expect(usersRepository.findTimeZone).toHaveBeenCalledWith(userId);
  });

  it('rejects a due time without a due date', async () => {
    await expect(
      service.create(userId, { title: 'No date', dueTime: '17:00' }),
    ).rejects.toThrow(BadRequestException);
    expect(tasksRepository.create).not.toHaveBeenCalled();
  });

  it('rejects local times that do not exist in the saved time zone', async () => {
    usersRepository.findTimeZone.mockResolvedValue('America/New_York');

    await expect(
      service.create(userId, {
        title: 'DST gap',
        dueDate: '2026-03-08',
        dueTime: '02:30',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tasksRepository.create).not.toHaveBeenCalled();
  });

  it('rejects an empty patch without calling the repository', async () => {
    await expect(service.update(userId, 'task_123', {})).rejects.toThrow(
      BadRequestException,
    );
    expect(tasksRepository.update).not.toHaveBeenCalled();
  });

  it('maps Prisma missing-record errors to NotFoundException', async () => {
    tasksRepository.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.update(userId, 'missing-task', { title: 'Updated title' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('rethrows unexpected repository errors', async () => {
    const error = new Error('Unexpected repository failure');
    tasksRepository.update.mockRejectedValue(error);

    await expect(
      service.update(userId, 'task_123', { title: 'Updated title' }),
    ).rejects.toBe(error);
  });

  it('deletes a task by ID', async () => {
    tasksRepository.delete.mockResolvedValue({ id: 'task_123' });

    await expect(service.remove(userId, 'task_123')).resolves.toBeUndefined();
    expect(tasksRepository.delete).toHaveBeenCalledWith(userId, 'task_123');
  });

  it('maps missing task deletion to NotFoundException', async () => {
    tasksRepository.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );

    await expect(service.remove(userId, 'missing-task')).rejects.toThrow(
      NotFoundException,
    );
  });
});
