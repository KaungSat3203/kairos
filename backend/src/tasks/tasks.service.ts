import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { UsersRepository } from '../auth/users.repository.js';
import { TasksRepository } from './tasks.repository.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';
import { isTaskOverdue, validateTaskDeadline } from './task-deadline.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly tasksRepository: TasksRepository,
    private readonly usersRepository: UsersRepository,
  ) {}

  async create(
    userId: string,
    createTaskDto: CreateTaskDto,
    aiIdempotencyKey?: string,
  ) {
    if (!createTaskDto.title.trim()) {
      throw new BadRequestException('Task title is required');
    }
    const timeZone = await this.getUserTimeZone(userId);
    validateTaskDeadline(
      {
        dueDate: createTaskDto.dueDate ?? null,
        dueTime: createTaskDto.dueTime ?? null,
      },
      timeZone,
    );
    const data = {
      title: createTaskDto.title.trim(),
      description: createTaskDto.description,
      priority: createTaskDto.priority,
      dueDate: createTaskDto.dueDate,
      dueTime: createTaskDto.dueTime,
    };
    const task = aiIdempotencyKey
      ? await this.tasksRepository.create(userId, data, aiIdempotencyKey)
      : await this.tasksRepository.create(userId, data);
    return this.withDeadline(task, timeZone);
  }

  async findByTitle(userId: string, title: string) {
    return this.tasksRepository.findByTitle(userId, title.trim());
  }

  async findAll(userId: string, query: ListTasksQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Page is too large');
    }

    const [result, timeZone] = await Promise.all([
      this.tasksRepository.findAll(userId, {
        page,
        limit,
        ...(query.completed === undefined
          ? {}
          : { completed: query.completed }),
      }),
      this.getUserTimeZone(userId),
    ]);
    return {
      ...result,
      data: result.data.map((task) => this.withDeadline(task, timeZone)),
    };
  }

  async findDueInRange(userId: string, startDate: string, endDate: string) {
    const [tasks, timeZone] = await Promise.all([
      this.tasksRepository.findDueInRange(userId, startDate, endDate),
      this.getUserTimeZone(userId),
    ]);
    return tasks.map((task) => this.withDeadline(task, timeZone));
  }

  async findAllForPlanned(userId: string) {
    const [tasks, timeZone] = await Promise.all([
      this.tasksRepository.findAllForPlanned(userId),
      this.getUserTimeZone(userId),
    ]);
    return tasks.map((task) => this.withDeadline(task, timeZone));
  }

  async findActiveForPlanned(userId: string) {
    const [tasks, timeZone] = await Promise.all([
      this.tasksRepository.findActiveForPlanned(userId),
      this.getUserTimeZone(userId),
    ]);
    return tasks.map((task) => this.withDeadline(task, timeZone));
  }

  async findCompletedForPlanned(
    userId: string,
    options: { skip: number; take: number },
  ) {
    const [result, timeZone] = await Promise.all([
      this.tasksRepository.findCompletedForPlanned(userId, options),
      this.getUserTimeZone(userId),
    ]);
    return {
      ...result,
      data: result.data.map((task) => this.withDeadline(task, timeZone)),
    };
  }

  async findById(userId: string, id: string) {
    const task = await this.tasksRepository.findById(userId, id);
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return this.withDeadline(task, await this.getUserTimeZone(userId));
  }

  async update(userId: string, id: string, data: UpdateTaskDto) {
    if (data.title !== undefined && !data.title.trim()) {
      throw new BadRequestException('Task title is required');
    }
    if (
      data.title === undefined &&
      data.description === undefined &&
      data.completed === undefined &&
      data.priority === undefined &&
      data.dueDate === undefined &&
      data.dueTime === undefined
    ) {
      throw new BadRequestException('At least one task field must be provided');
    }

    let timeZone: string | undefined;
    let dueTime = data.dueTime;
    if (data.dueDate !== undefined || data.dueTime !== undefined) {
      const current = await this.tasksRepository.findById(userId, id);
      if (!current) throw new NotFoundException('Task not found');
      timeZone = await this.getUserTimeZone(userId);
      const dueDate =
        data.dueDate === undefined ? current.dueDate : data.dueDate;
      dueTime =
        data.dueDate === null && data.dueTime === undefined
          ? null
          : data.dueTime === undefined
            ? current.dueTime
            : data.dueTime;
      validateTaskDeadline(
        { dueDate: dueDate ?? null, dueTime: dueTime ?? null },
        timeZone,
      );
    }

    const task = await this.runTaskWrite(() =>
      this.tasksRepository.update(userId, id, {
        title: data.title?.trim(),
        description: data.description,
        completed: data.completed,
        priority: data.priority,
        dueDate: data.dueDate,
        dueTime,
      }),
    );
    return this.withDeadline(
      task,
      timeZone ?? (await this.getUserTimeZone(userId)),
    );
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.runTaskWrite(() => this.tasksRepository.delete(userId, id));
  }

  private async runTaskWrite<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Task not found');
      }

      throw error;
    }
  }

  private async getUserTimeZone(userId: string) {
    const timeZone = await this.usersRepository.findTimeZone(userId);
    if (!timeZone) throw new NotFoundException('User not found');
    return timeZone;
  }

  private withDeadline<
    T extends { dueDate: string | null; dueTime: string | null },
  >(task: T, timeZone: string) {
    return {
      ...task,
      isOverdue:
        'completed' in task &&
        task.completed === false &&
        isTaskOverdue(task, timeZone, new Date()),
    };
  }
}
