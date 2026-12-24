import { Injectable } from '@nestjs/common';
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

function serializeTask<T extends { dueDate: Date | null }>(task: T) {
  return {
    ...task,
    dueDate: task.dueDate?.toISOString().slice(0, 10) ?? null,
  };
}

@Injectable()
export class TasksRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, data: CreateTaskDto) {
    const task = await this.prisma.task.create({
      data: {
        userId,
        title: data.title,
        description: data.description,
        priority: data.priority,
        dueDate: toDueDate(data.dueDate),
      },
    });
    return serializeTask(task);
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

  async findById(userId: string, id: string) {
    const task = await this.prisma.task.findUnique({
      where: { id, userId },
    });
    return task ? serializeTask(task) : null;
  }

  async update(userId: string, id: string, data: UpdateTaskDto) {
    const task = await this.prisma.task.update({
      where: { id, userId },
      data: {
        title: data.title,
        description: data.description,
        completed: data.completed,
        priority: data.priority,
        dueDate: toDueDate(data.dueDate),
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
