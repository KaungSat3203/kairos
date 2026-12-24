import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { TasksRepository } from './tasks.repository.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';

@Injectable()
export class TasksService {
  constructor(private readonly tasksRepository: TasksRepository) {}

  create(userId: string, createTaskDto: CreateTaskDto) {
    return this.tasksRepository.create(userId, createTaskDto);
  }

  findAll(userId: string, query: ListTasksQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Page is too large');
    }

    return this.tasksRepository.findAll(userId, {
      page,
      limit,
      ...(query.completed === undefined ? {} : { completed: query.completed }),
    });
  }

  findDueInRange(userId: string, startDate: string, endDate: string) {
    return this.tasksRepository.findDueInRange(userId, startDate, endDate);
  }

  findAllForPlanned(userId: string) {
    return this.tasksRepository.findAllForPlanned(userId);
  }

  async findById(userId: string, id: string) {
    const task = await this.tasksRepository.findById(userId, id);
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  async update(userId: string, id: string, data: UpdateTaskDto) {
    if (
      data.title === undefined &&
      data.description === undefined &&
      data.completed === undefined &&
      data.priority === undefined &&
      data.dueDate === undefined
    ) {
      throw new BadRequestException('At least one task field must be provided');
    }

    return this.runTaskWrite(() =>
      this.tasksRepository.update(userId, id, data),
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
}
