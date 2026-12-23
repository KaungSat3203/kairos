import {
  BadRequestException,
  Injectable,
  Logger,
  type HttpException,
} from '@nestjs/common';
import { performance } from 'node:perf_hooks';
import { TasksService } from '../tasks/tasks.service.js';

export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: boolean;
  };
}

export type AiToolExecutor = (
  name: string,
  argumentsJson: string,
  userId: string,
) => Promise<unknown>;

@Injectable()
export class AiToolRegistry {
  private readonly logger = new Logger(AiToolRegistry.name);

  constructor(private readonly tasksService: TasksService) {}

  definitions(): AiToolDefinition[] {
    return [
      {
        name: 'get_tasks',
        description: 'Retrieve the authenticated user tasks.',
        parameters: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            completed: { type: 'boolean' },
          },
          additionalProperties: false,
        },
      },
      {
        name: 'get_task',
        description: 'Retrieve one task owned by the authenticated user.',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', minLength: 1 },
          },
          required: ['id'],
          additionalProperties: false,
        },
      },
      {
        name: 'create_task',
        description:
          'Create a task owned by the authenticated user. Use this only for a clear user request to create a task.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 1, maxLength: 200 },
            description: { type: 'string', maxLength: 2000 },
            priority: { type: 'string', enum: ['low', 'medium', 'high'] },
            dueDate: {
              type: 'string',
              pattern: '^\\d{4}-\\d{2}-\\d{2}$',
            },
            approved: { type: 'boolean', const: true },
          },
          required: ['title', 'approved'],
          additionalProperties: false,
        },
      },
      {
        name: 'update_task',
        description:
          'Update fields on one task owned by the authenticated user.',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', minLength: 1 },
            title: { type: 'string', minLength: 1, maxLength: 200 },
            description: {
              anyOf: [{ type: 'string', maxLength: 2000 }, { type: 'null' }],
            },
            completed: { type: 'boolean' },
            priority: { type: 'string', enum: ['low', 'medium', 'high'] },
            dueDate: {
              anyOf: [
                { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
                { type: 'null' },
              ],
            },
            approved: { type: 'boolean', const: true },
          },
          required: ['id', 'approved'],
          additionalProperties: false,
        },
      },
      {
        name: 'complete_task',
        description:
          'Mark one task owned by the authenticated user as completed.',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', minLength: 1 },
            approved: { type: 'boolean', const: true },
          },
          required: ['id', 'approved'],
          additionalProperties: false,
        },
      },
    ];
  }

  async execute(
    name: string,
    argumentsJson: string,
    userId: string,
  ): Promise<unknown> {
    const startedAt = performance.now();
    try {
      const result = await this.executeValidated(name, argumentsJson, userId);
      this.logger.log('AI tool execution completed', {
        event: 'ai_tool_execution',
        success: true,
        toolName: name,
        userId,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      });
      return result;
    } catch (error) {
      const httpError = error as Partial<HttpException>;
      this.logger.warn('AI tool execution failed', {
        event: 'ai_tool_execution',
        success: false,
        toolName: name,
        userId,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        errorCode:
          typeof httpError.getStatus === 'function'
            ? String(httpError.getStatus())
            : error instanceof Error
              ? error.constructor.name
              : 'UnknownError',
      });
      throw error;
    }
  }

  private async executeValidated(
    name: string,
    argumentsJson: string,
    userId: string,
  ): Promise<unknown> {
    let args: unknown;
    try {
      args = JSON.parse(argumentsJson);
    } catch {
      throw new BadRequestException('Invalid tool arguments');
    }
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      throw new BadRequestException('Invalid tool arguments');
    }

    const values = args as Record<string, unknown>;
    if (name === 'get_tasks') {
      const page = values.page === undefined ? 1 : values.page;
      const limit = values.limit === undefined ? 20 : values.limit;
      if (
        !Number.isInteger(page) ||
        Number(page) < 1 ||
        !Number.isInteger(limit) ||
        Number(limit) < 1 ||
        Number(limit) > 100
      ) {
        throw new BadRequestException('Invalid get_tasks arguments');
      }
      if (
        values.completed !== undefined &&
        typeof values.completed !== 'boolean'
      ) {
        throw new BadRequestException('Invalid get_tasks arguments');
      }
      return this.tasksService.findAll(userId, {
        page: Number(page),
        limit: Number(limit),
        completed:
          typeof values.completed === 'boolean' ? values.completed : undefined,
      });
    }

    if (name === 'get_task') {
      if (typeof values.id !== 'string' || values.id.trim().length === 0) {
        throw new BadRequestException('Invalid get_task arguments');
      }
      return this.tasksService.findById(userId, values.id);
    }

    if (name === 'create_task') {
      if (values.approved !== true) {
        throw new BadRequestException(
          'Task creation requires explicit approval',
        );
      }
      if (
        typeof values.title !== 'string' ||
        values.title.trim().length === 0 ||
        values.title.length > 200
      ) {
        throw new BadRequestException('Invalid create_task arguments');
      }
      if (
        values.description !== undefined &&
        (typeof values.description !== 'string' ||
          values.description.length > 2000)
      ) {
        throw new BadRequestException('Invalid create_task arguments');
      }
      if (
        values.priority !== undefined &&
        values.priority !== 'low' &&
        values.priority !== 'medium' &&
        values.priority !== 'high'
      ) {
        throw new BadRequestException('Invalid create_task arguments');
      }
      if (
        values.dueDate !== undefined &&
        (typeof values.dueDate !== 'string' ||
          !this.isValidCalendarDate(values.dueDate))
      ) {
        throw new BadRequestException('Invalid create_task arguments');
      }

      return this.tasksService.create(userId, {
        title: values.title.trim(),
        ...(typeof values.description === 'string'
          ? { description: values.description }
          : {}),
        ...(values.priority === 'low' ||
        values.priority === 'medium' ||
        values.priority === 'high'
          ? { priority: values.priority }
          : {}),
        ...(typeof values.dueDate === 'string'
          ? { dueDate: values.dueDate }
          : {}),
      });
    }

    if (name === 'update_task') {
      if (values.approved !== true) {
        throw new BadRequestException('Task update requires explicit approval');
      }
      if (typeof values.id !== 'string' || values.id.trim().length === 0) {
        throw new BadRequestException('Invalid update_task arguments');
      }

      const patchKeys = [
        'approved',
        'title',
        'description',
        'completed',
        'priority',
        'dueDate',
      ] as const;
      const patch = {} as {
        title?: string;
        description?: string | null;
        completed?: boolean;
        priority?: 'low' | 'medium' | 'high';
        dueDate?: string | null;
      };

      const hasUnknownKey = Object.keys(values).some(
        (key) =>
          key !== 'id' &&
          !patchKeys.includes(key as (typeof patchKeys)[number]),
      );
      if (hasUnknownKey) {
        throw new BadRequestException('Invalid update_task arguments');
      }

      if (values.title !== undefined) {
        if (
          typeof values.title !== 'string' ||
          values.title.trim().length === 0 ||
          values.title.length > 200
        ) {
          throw new BadRequestException('Invalid update_task arguments');
        }
        patch.title = values.title.trim();
      }
      if (values.description !== undefined) {
        if (
          values.description !== null &&
          (typeof values.description !== 'string' ||
            values.description.length > 2000)
        ) {
          throw new BadRequestException('Invalid update_task arguments');
        }
        patch.description = values.description as string | null;
      }
      if (values.completed !== undefined) {
        if (typeof values.completed !== 'boolean') {
          throw new BadRequestException('Invalid update_task arguments');
        }
        patch.completed = values.completed;
      }
      if (values.priority !== undefined) {
        if (
          values.priority !== 'low' &&
          values.priority !== 'medium' &&
          values.priority !== 'high'
        ) {
          throw new BadRequestException('Invalid update_task arguments');
        }
        patch.priority = values.priority;
      }
      if (values.dueDate !== undefined) {
        if (
          values.dueDate !== null &&
          (typeof values.dueDate !== 'string' ||
            !this.isValidCalendarDate(values.dueDate))
        ) {
          throw new BadRequestException('Invalid update_task arguments');
        }
        patch.dueDate = values.dueDate as string | null;
      }

      if (Object.keys(patch).length === 0) {
        throw new BadRequestException(
          'At least one task field must be provided',
        );
      }

      return this.tasksService.update(userId, values.id, patch);
    }

    if (name === 'complete_task') {
      if (values.approved !== true) {
        throw new BadRequestException(
          'Task completion requires explicit approval',
        );
      }
      if (
        typeof values.id !== 'string' ||
        values.id.trim().length === 0 ||
        Object.keys(values).some((key) => key !== 'id' && key !== 'approved')
      ) {
        throw new BadRequestException('Invalid complete_task arguments');
      }
      return this.tasksService.update(userId, values.id, { completed: true });
    }

    throw new BadRequestException(`Unknown AI tool: ${name}`);
  }

  private isValidCalendarDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }
}
