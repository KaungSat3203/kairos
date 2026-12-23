import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { TasksRepository } from './tasks.repository.js';
import { TasksService } from './tasks.service.js';

describe('TasksService', () => {
  const userId = 'user_123';
  let service: TasksService;
  let tasksRepository: {
    create: ReturnType<typeof vi.fn>;
    findAll: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    tasksRepository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: TasksRepository, useValue: tasksRepository },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
  });

  it('delegates task creation to the repository', async () => {
    const data = { title: 'Read a book' };
    const task = { id: 'task_123', ...data };
    tasksRepository.create.mockResolvedValue(task);

    await expect(service.create(userId, data)).resolves.toBe(task);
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
    ).resolves.toBe(page);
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

  it('rejects page numbers that produce unsafe database offsets', () => {
    expect(() =>
      service.findAll(userId, {
        page: Number.MAX_SAFE_INTEGER,
        limit: 100,
      }),
    ).toThrow(BadRequestException);
    expect(tasksRepository.findAll).not.toHaveBeenCalled();
  });

  it('returns a task found by ID', async () => {
    const task = {
      id: 'task_123',
      title: 'Read a book',
      description: null,
      completed: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    tasksRepository.findById.mockResolvedValue(task);

    await expect(service.findById(userId, task.id)).resolves.toEqual(task);
    expect(tasksRepository.findById).toHaveBeenCalledWith(userId, task.id);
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

    await expect(service.update(userId, 'task_123', data)).resolves.toEqual(
      updatedTask,
    );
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
    tasksRepository.update.mockResolvedValue({
      id: 'task_123',
      dueDate: '2026-12-31',
    });

    await expect(
      service.update(userId, 'task_123', { dueDate: '2026-12-31' }),
    ).resolves.toMatchObject({ dueDate: '2026-12-31' });

    tasksRepository.update.mockResolvedValue({
      id: 'task_123',
      dueDate: null,
    });

    await expect(
      service.update(userId, 'task_123', { dueDate: null }),
    ).resolves.toMatchObject({ dueDate: null });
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
