import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';

function toDueDate(value: string | null | undefined) {
  if (value === undefined || value === null) {
    return value;
  }

  return new Date(`${value}T00:00:00.000Z`);
}

function toDueTime(value: string | null | undefined) {
  if (value === undefined || value === null) {
    return value;
  }

  return new Date(`1970-01-01T${value}:00.000Z`);
}

function serializeTask<
  T extends {
    dueDate: Date | null;
    dueTime: Date | null;
    aiIdempotencyKey?: string | null;
  },
>(task: T) {
  const { aiIdempotencyKey: _aiIdempotencyKey, ...safeTask } = task;
  return {
    ...safeTask,
    dueDate: task.dueDate?.toISOString().slice(0, 10) ?? null,
    dueTime: task.dueTime?.toISOString().slice(11, 16) ?? null,
  };
}

@Injectable()
export class TasksRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, data: CreateTaskDto, aiIdempotencyKey?: string) {
    let task;
    try {
      task = await this.prisma.task.create({
        data: {
          userId,
          title: data.title,
          description: data.description,
          priority: data.priority,
          dueDate: toDueDate(data.dueDate),
          dueTime: toDueTime(data.dueTime),
          ...(aiIdempotencyKey ? { aiIdempotencyKey } : {}),
        },
      });
    } catch (error) {
      if (
        !aiIdempotencyKey ||
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      ) {
        throw error;
      }
      task = await this.prisma.task.findUnique({
        where: { aiIdempotencyKey },
      });
      if (!task) throw error;
    }
    return serializeTask(task);
  }

  async findByTitle(userId: string, title: string) {
    const tasks = await this.prisma.task.findMany({
      where: {
        userId,
        title: { contains: title, mode: 'insensitive' },
      },
      orderBy: [{ completed: 'asc' }, { updatedAt: 'desc' }, { id: 'desc' }],
    });
    return tasks.map(serializeTask);
  }

  async findAll(
    userId: string,
    options: ListTasksQueryDto & { page: number; limit: number },
  ) {
    const where =
      options.completed === undefined
        ? { userId }
        : { userId, completed: options.completed };
    const [tasks, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        skip: (options.page - 1) * options.limit,
        take: options.limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      data: tasks.map(serializeTask),
      meta: {
        page: options.page,
        limit: options.limit,
        total,
        totalPages: Math.ceil(total / options.limit),
      },
    };
  }

  async findDueInRange(userId: string, startDate: string, endDate: string) {
    const tasks = await this.prisma.task.findMany({
      where: {
        userId,
        dueDate: {
          gte: new Date(`${startDate}T00:00:00.000Z`),
          lte: new Date(`${endDate}T00:00:00.000Z`),
        },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    return tasks.map(serializeTask);
  }

  async findAllForPlanned(userId: string) {
    const tasks = await this.prisma.task.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return tasks.map(serializeTask);
  }

  async findActiveForPlanned(userId: string) {
    const tasks = await this.prisma.task.findMany({
      where: { userId, completed: false },
      orderBy: [
        { dueDate: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
    return tasks.map(serializeTask);
  }

  async findCompletedForPlanned(
    userId: string,
    options: { skip: number; take: number },
  ) {
    const where = { userId, completed: true };
    const [tasks, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        skip: options.skip,
        take: options.take,
        orderBy: [
          { completedAt: { sort: 'desc', nulls: 'last' } },
          { id: 'desc' },
        ],
      }),
      this.prisma.task.count({ where }),
    ]);

    return { data: tasks.map(serializeTask), total };
  }

  async findById(userId: string, id: string) {
    const task = await this.prisma.task.findUnique({
      where: { id, userId },
    });
    return task ? serializeTask(task) : null;
  }

  async update(userId: string, id: string, data: UpdateTaskDto) {
    const current =
      data.completed === undefined
        ? null
        : await this.prisma.task.findUnique({
            where: { id, userId },
            select: { completed: true },
          });
    const completionChanged =
      data.completed !== undefined && current?.completed !== data.completed;
    const task = await this.prisma.task.update({
      where: { id, userId },
      data: {
        title: data.title,
        description: data.description,
        completed: data.completed,
        ...(completionChanged
          ? { completedAt: data.completed ? new Date() : null }
          : {}),
        priority: data.priority,
        dueDate: toDueDate(data.dueDate),
        dueTime: toDueTime(data.dueTime),
      },
    });
    return serializeTask(task);
  }

  async delete(userId: string, id: string) {
    return this.prisma.task.delete({
      where: { id, userId },
    });
  }
}
