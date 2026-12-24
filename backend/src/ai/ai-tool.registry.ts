import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { performance } from 'node:perf_hooks';
import { Prisma } from '../generated/prisma/client.js';
import { TasksService } from '../tasks/tasks.service.js';
import { EventsService } from '../events/events.service.js';

function sanitizeDiagnosticText(value: string) {
  return value
    .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[REDACTED_DATABASE_URL]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(
      /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
      '[REDACTED_TOKEN]',
    )
    .replace(
      /\b(password|passwd|token|secret|api[_-]?key|authorization)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1$2[REDACTED]',
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .slice(0, 8000);
}

function sanitizeDiagnosticValue(value: unknown): unknown {
  if (typeof value === 'string') return sanitizeDiagnosticText(value);
  if (Array.isArray(value)) {
    return value.slice(0, 30).map(sanitizeDiagnosticValue);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !/\b(password|passwd|token|secret|authorization|params?)\b/i.test(
              key,
            ),
        )
        .slice(0, 50)
        .map(([key, item]) => [key, sanitizeDiagnosticValue(item)]),
    );
  }
  return value;
}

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

  constructor(
    private readonly tasksService: TasksService,
    private readonly eventsService: EventsService,
  ) {}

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
      {
        name: 'create_event',
        description:
          "Schedule an event for the authenticated user. startAt and endAt must be local YYYY-MM-DDTHH:mm times in the user's configured time zone. Do not invent missing date or duration details. approved must be true only when the user explicitly requested scheduling.",
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 1, maxLength: 200 },
            description: { type: 'string', maxLength: 2000 },
            startAt: {
              type: 'string',
              pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
            },
            endAt: {
              type: 'string',
              pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
            },
            approved: { type: 'boolean', const: true },
          },
          required: ['title', 'startAt', 'endAt', 'approved'],
          additionalProperties: false,
        },
      },
      {
        name: 'get_events',
        description:
          "Retrieve the authenticated user's events, optionally within inclusive local calendar dates in the user's configured time zone.",
        parameters: {
          type: 'object',
          properties: {
            startDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            endDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          },
          additionalProperties: false,
        },
      },
      {
        name: 'update_event',
        description:
          "Update an event owned by the authenticated user. Identify it by id, or by its exact eventTitle and originalStartAt local time from the user's configured time zone. New startAt/endAt values are local YYYY-MM-DDTHH:mm. Never move an event as a response to a conflict unless the user explicitly chooses that change.",
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', minLength: 1 },
            eventTitle: { type: 'string', minLength: 1, maxLength: 200 },
            originalStartAt: {
              type: 'string',
              pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
            },
            title: { type: 'string', minLength: 1, maxLength: 200 },
            description: {
              anyOf: [{ type: 'string', maxLength: 2000 }, { type: 'null' }],
            },
            startAt: {
              type: 'string',
              pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
            },
            endAt: {
              type: 'string',
              pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
            },
            approved: { type: 'boolean', const: true },
          },
          required: ['approved'],
          additionalProperties: false,
        },
      },
      {
        name: 'cancel_event',
        description:
          'Cancel an event owned by the authenticated user. Only call after a clear user request to cancel.',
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
      {
        name: 'check_schedule',
        description:
          "Retrieve scheduled events and task deadlines separately for an inclusive local date range in the user's configured time zone. Events reserve time; task due dates do not.",
        parameters: {
          type: 'object',
          properties: {
            startDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            endDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          },
          required: ['startDate', 'endDate'],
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
      const isPrismaKnownError =
        error instanceof Prisma.PrismaClientKnownRequestError;
      const developmentDiagnostics = process.env.NODE_ENV === 'development';
      this.logger.warn('AI tool execution failed', {
        event: 'ai_tool_execution',
        success: false,
        toolName: name,
        userId,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        errorCode: isPrismaKnownError
          ? error.code
          : error instanceof HttpException
            ? String(error.getStatus())
            : error instanceof Error
              ? error.constructor.name
              : 'UnknownError',
        ...(isPrismaKnownError
          ? {
              prismaCode: error.code,
              ...(developmentDiagnostics
                ? {
                    prismaMessage: sanitizeDiagnosticText(error.message),
                    prismaMeta: sanitizeDiagnosticValue(error.meta),
                    prismaStack: error.stack
                      ? sanitizeDiagnosticText(error.stack)
                      : undefined,
                  }
                : {}),
            }
          : {}),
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

    if (name === 'create_event') {
      if (values.approved !== true) {
        throw new BadRequestException(
          'Event creation requires explicit user approval',
        );
      }
      if (
        typeof values.title !== 'string' ||
        values.title.trim().length === 0 ||
        values.title.length > 200 ||
        typeof values.startAt !== 'string' ||
        !this.isValidLocalDateTime(values.startAt) ||
        typeof values.endAt !== 'string' ||
        !this.isValidLocalDateTime(values.endAt) ||
        (values.description !== undefined &&
          (typeof values.description !== 'string' ||
            values.description.length > 2000)) ||
        Object.keys(values).some(
          (key) =>
            !['title', 'description', 'startAt', 'endAt', 'approved'].includes(
              key,
            ),
        )
      ) {
        throw new BadRequestException('Invalid create_event arguments');
      }
      return this.eventsService.create(userId, {
        title: values.title.trim(),
        ...(typeof values.description === 'string'
          ? { description: values.description }
          : {}),
        startAt: values.startAt,
        endAt: values.endAt,
      });
    }

    if (name === 'get_events') {
      if (
        (values.startDate !== undefined &&
          (typeof values.startDate !== 'string' ||
            !this.isValidCalendarDate(values.startDate))) ||
        (values.endDate !== undefined &&
          (typeof values.endDate !== 'string' ||
            !this.isValidCalendarDate(values.endDate))) ||
        Object.keys(values).some(
          (key) => key !== 'startDate' && key !== 'endDate',
        )
      ) {
        throw new BadRequestException('Invalid get_events arguments');
      }
      return this.eventsService.findAll(userId, {
        ...(typeof values.startDate === 'string'
          ? { startDate: values.startDate }
          : {}),
        ...(typeof values.endDate === 'string'
          ? { endDate: values.endDate }
          : {}),
      });
    }

    if (name === 'update_event') {
      if (values.approved !== true) {
        throw new BadRequestException(
          'Event update requires explicit user approval',
        );
      }
      const byId = typeof values.id === 'string' && values.id.trim().length > 0;
      const byReference =
        typeof values.eventTitle === 'string' &&
        values.eventTitle.trim().length > 0 &&
        typeof values.originalStartAt === 'string' &&
        this.isValidLocalDateTime(values.originalStartAt);
      if (
        byId === byReference ||
        (values.id !== undefined && !byId) ||
        (values.eventTitle !== undefined &&
          (typeof values.eventTitle !== 'string' || !byReference)) ||
        (values.originalStartAt !== undefined &&
          (typeof values.originalStartAt !== 'string' || !byReference))
      ) {
        throw new BadRequestException('Invalid update_event identifier');
      }

      const allowedKeys = [
        'id',
        'eventTitle',
        'originalStartAt',
        'title',
        'description',
        'startAt',
        'endAt',
        'approved',
      ];
      if (
        Object.keys(values).some((key) => !allowedKeys.includes(key)) ||
        (values.title !== undefined &&
          (typeof values.title !== 'string' ||
            values.title.trim().length === 0 ||
            values.title.length > 200)) ||
        (values.description !== undefined &&
          values.description !== null &&
          (typeof values.description !== 'string' ||
            values.description.length > 2000)) ||
        (values.startAt !== undefined &&
          (typeof values.startAt !== 'string' ||
            !this.isValidLocalDateTime(values.startAt))) ||
        (values.endAt !== undefined &&
          (typeof values.endAt !== 'string' ||
            !this.isValidLocalDateTime(values.endAt)))
      ) {
        throw new BadRequestException('Invalid update_event arguments');
      }

      const update = {
        ...(typeof values.title === 'string'
          ? { title: values.title.trim() }
          : {}),
        ...(values.description === null ||
        typeof values.description === 'string'
          ? { description: values.description }
          : {}),
        ...(typeof values.startAt === 'string'
          ? { startAt: values.startAt }
          : {}),
        ...(typeof values.endAt === 'string' ? { endAt: values.endAt } : {}),
      };
      if (Object.keys(update).length === 0) {
        throw new BadRequestException(
          'At least one event field must be provided',
        );
      }
      if (byId) {
        return this.eventsService.update(userId, values.id as string, update);
      }
      return this.eventsService.updateByReference(
        userId,
        values.eventTitle as string,
        values.originalStartAt as string,
        update,
      );
    }

    if (name === 'cancel_event') {
      if (
        values.approved !== true ||
        typeof values.id !== 'string' ||
        values.id.trim().length === 0 ||
        Object.keys(values).some((key) => key !== 'id' && key !== 'approved')
      ) {
        throw new BadRequestException(
          'Event cancellation requires an id and explicit approval',
        );
      }
      return this.eventsService.cancel(userId, values.id);
    }

    if (name === 'check_schedule') {
      if (
        typeof values.startDate !== 'string' ||
        !this.isValidCalendarDate(values.startDate) ||
        typeof values.endDate !== 'string' ||
        !this.isValidCalendarDate(values.endDate) ||
        values.endDate < values.startDate ||
        Object.keys(values).some(
          (key) => key !== 'startDate' && key !== 'endDate',
        )
      ) {
        throw new BadRequestException('Invalid check_schedule arguments');
      }
      return this.eventsService.getSchedule(userId, {
        startDate: values.startDate,
        endDate: values.endDate,
      });
    }

    throw new BadRequestException(`Unknown AI tool: ${name}`);
  }

  private isValidLocalDateTime(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
    const [date, time] = value.split('T');
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = time.split(':').map(Number);
    const check = new Date(Date.UTC(year, month - 1, day, hour, minute));
    return (
      check.getUTCFullYear() === year &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day &&
      hour <= 23 &&
      minute <= 59
    );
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
