import { createHash } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { performance } from 'node:perf_hooks';
import { Prisma } from '../generated/prisma/client.js';
import { ConversationsRepository } from './conversations.repository.js';
import { isExplicitDeletionConfirmation } from './delete-confirmation.js';
import { EventsService } from '../events/events.service.js';
import {
  dateToLocalDateTime,
  localDateTimeToDate,
} from '../events/time-zone.js';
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

export type AiToolContext = {
  conversationId: string;
  userMessage: string;
  clientMessageId?: string;
};

type ToolFailure = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

function failure(
  code: string,
  message: string,
  details?: unknown,
): ToolFailure {
  return {
    success: false,
    error: { code, message, ...(details === undefined ? {} : { details }) },
  };
}

function success(data: unknown) {
  return { success: true, data };
}

function normalizeTitle(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function publicTask(task: Record<string, unknown>) {
  return {
    title: task.title,
    description: task.description,
    completed: task.completed,
    priority: task.priority,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
  };
}

function publicEvent(event: Record<string, unknown>) {
  return {
    title: event.title,
    description: event.description,
    startAt:
      event.startAt instanceof Date
        ? event.startAt.toISOString()
        : event.startAt,
    endAt:
      event.endAt instanceof Date ? event.endAt.toISOString() : event.endAt,
    status: event.status,
  };
}

function onlyKeys(values: Record<string, unknown>, allowed: string[]) {
  return Object.keys(values).every((key) => allowed.includes(key));
}

@Injectable()
export class AiToolRegistry {
  private readonly logger = new Logger(AiToolRegistry.name);

  constructor(
    private readonly tasksService: TasksService,
    private readonly eventsService: EventsService,
    private readonly conversationsRepository: ConversationsRepository,
  ) {}

  definitions(): AiToolDefinition[] {
    return [
      {
        name: 'get_tasks',
        description:
          "Retrieve the authenticated user's tasks. Use task names in all user-facing replies; never mention internal identifiers.",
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
        description:
          'Retrieve one of the authenticated user tasks by its title. Never ask for a database ID.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 1, maxLength: 200 },
          },
          required: ['title'],
          additionalProperties: false,
        },
      },
      {
        name: 'create_task',
        description:
          'Create a task for the authenticated user only after a clear user request. Dates are local to the user time zone. A date-only deadline today is valid; reject past deadlines. Never mention internal IDs.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 1, maxLength: 200 },
            description: { type: 'string', maxLength: 2000 },
            priority: { type: 'string', enum: ['low', 'medium', 'high'] },
            dueDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            dueTime: {
              type: 'string',
              pattern: '^(?:[01]\\d|2[0-3]):[0-5]\\d$',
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
          'Update a task identified by its exact title. If the title is ambiguous, ask which task the user means. Only update after a clear user request. Never ask for or mention database IDs.',
        parameters: {
          type: 'object',
          properties: {
            taskTitle: { type: 'string', minLength: 1, maxLength: 200 },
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
            dueTime: {
              anyOf: [
                { type: 'string', pattern: '^(?:[01]\\d|2[0-3]):[0-5]\\d$' },
                { type: 'null' },
              ],
            },
            approved: { type: 'boolean', const: true },
          },
          required: ['taskTitle', 'approved'],
          additionalProperties: false,
        },
      },
      {
        name: 'complete_task',
        description:
          'Complete a task by its exact title, only after a clear user request. If the title is ambiguous, ask the user to clarify. Never ask for or mention database IDs.',
        parameters: {
          type: 'object',
          properties: {
            taskTitle: { type: 'string', minLength: 1, maxLength: 200 },
            approved: { type: 'boolean', const: true },
          },
          required: ['taskTitle', 'approved'],
          additionalProperties: false,
        },
      },
      {
        name: 'delete_task',
        description:
          'Request deletion of a task by its exact title. The backend will ask the user to confirm; an approved argument is not accepted. Never delete until the user confirms the specific task.',
        parameters: {
          type: 'object',
          properties: {
            taskTitle: { type: 'string', minLength: 1, maxLength: 200 },
          },
          required: ['taskTitle'],
          additionalProperties: false,
        },
      },
      {
        name: 'create_event',
        description:
          "Schedule an event for the authenticated user. startAt/endAt must be local YYYY-MM-DDTHH:mm times in the user's configured time zone and must not be in the past. Do not invent missing date or duration details. Only schedule after a clear user request. Never mention internal IDs.",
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
          "Retrieve the authenticated user's events, optionally within inclusive local calendar dates. Refer to events by title and time, never by internal identifier.",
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
          "Update an event identified by its exact title and original local start time in the user's time zone. New start/end times are local YYYY-MM-DDTHH:mm and cannot be in the past. Never move an event in response to a conflict unless the user explicitly chooses the change.",
        parameters: {
          type: 'object',
          properties: {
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
          required: ['eventTitle', 'originalStartAt', 'approved'],
          additionalProperties: false,
        },
      },
      {
        name: 'cancel_event',
        description:
          'Cancel a scheduled event using its exact title and original local start time. Only call after a clear user request. Never ask for or mention an internal identifier.',
        parameters: {
          type: 'object',
          properties: {
            eventTitle: { type: 'string', minLength: 1, maxLength: 200 },
            originalStartAt: {
              type: 'string',
              pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
            },
            approved: { type: 'boolean', const: true },
          },
          required: ['eventTitle', 'originalStartAt', 'approved'],
          additionalProperties: false,
        },
      },
      {
        name: 'check_schedule',
        description:
          "Retrieve scheduled events and task deadlines separately for an inclusive local date range in the user's configured time zone.",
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
    context?: AiToolContext,
  ): Promise<unknown> {
    const startedAt = performance.now();
    try {
      const result = await this.executeValidated(
        name,
        argumentsJson,
        userId,
        context,
      );
      const resultSucceeded =
        !result ||
        typeof result !== 'object' ||
        !('success' in result) ||
        result.success !== false;
      this.logger.log('AI tool execution completed', {
        event: 'ai_tool_execution',
        success: resultSucceeded,
        toolName: name,
        userId,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      });
      return result;
    } catch (error) {
      const knownPrismaError =
        error instanceof Prisma.PrismaClientKnownRequestError;
      this.logger.warn('AI tool execution failed', {
        event: 'ai_tool_execution',
        success: false,
        toolName: name,
        userId,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        errorCode: knownPrismaError
          ? error.code
          : error instanceof HttpException
            ? String(error.getStatus())
            : error instanceof Error
              ? error.constructor.name
              : 'UnknownError',
      });
      return this.failureFor(error);
    }
  }

  private async executeValidated(
    name: string,
    argumentsJson: string,
    userId: string,
    context?: AiToolContext,
  ): Promise<unknown> {
    let args: unknown;
    try {
      args = JSON.parse(argumentsJson);
    } catch {
      return failure('INVALID_ARGUMENTS', 'The tool arguments are invalid.');
    }
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      return failure('INVALID_ARGUMENTS', 'The tool arguments are invalid.');
    }
    const values = args as Record<string, unknown>;

    if (name === 'get_tasks') {
      const page = values.page === undefined ? 1 : values.page;
      const limit = values.limit === undefined ? 20 : values.limit;
      if (
        !onlyKeys(values, ['page', 'limit', 'completed']) ||
        !Number.isInteger(page) ||
        Number(page) < 1 ||
        !Number.isInteger(limit) ||
        Number(limit) < 1 ||
        Number(limit) > 100 ||
        (values.completed !== undefined &&
          typeof values.completed !== 'boolean')
      ) {
        return failure('INVALID_ARGUMENTS', 'The task query is invalid.');
      }
      const result = await this.tasksService.findAll(userId, {
        page: Number(page),
        limit: Number(limit),
        ...(typeof values.completed === 'boolean'
          ? { completed: values.completed }
          : {}),
      });
      return success({
        tasks: result.data.map((task) =>
          publicTask(task as unknown as Record<string, unknown>),
        ),
        meta: result.meta,
      });
    }

    if (name === 'get_task') {
      if (
        !onlyKeys(values, ['title']) ||
        typeof values.title !== 'string' ||
        !values.title.trim()
      ) {
        return failure('INVALID_ARGUMENTS', 'Provide a task title.');
      }
      const resolution = await this.resolveTask(userId, values.title);
      if (resolution.kind !== 'matched') {
        return this.taskResolutionFailure(resolution);
      }
      return success(
        publicTask(resolution.task as unknown as Record<string, unknown>),
      );
    }

    if (name === 'create_task') {
      if (
        !onlyKeys(values, [
          'title',
          'description',
          'priority',
          'dueDate',
          'dueTime',
          'approved',
        ])
      ) {
        return failure('INVALID_ARGUMENTS', 'The task details are invalid.');
      }
      if (values.approved !== true) {
        return failure(
          'APPROVAL_REQUIRED',
          'The user must clearly request task creation.',
        );
      }
      if (
        typeof values.title !== 'string' ||
        !values.title.trim() ||
        values.title.length > 200 ||
        (values.description !== undefined &&
          (typeof values.description !== 'string' ||
            values.description.length > 2000)) ||
        (values.priority !== undefined &&
          values.priority !== 'low' &&
          values.priority !== 'medium' &&
          values.priority !== 'high')
      ) {
        return failure('INVALID_ARGUMENTS', 'The task details are invalid.');
      }
      if (
        (values.dueDate !== undefined &&
          (typeof values.dueDate !== 'string' ||
            !this.isValidCalendarDate(values.dueDate))) ||
        (values.dueTime !== undefined &&
          (typeof values.dueTime !== 'string' ||
            !this.isValidTime(values.dueTime)))
      ) {
        return failure('INVALID_DATE', 'The task deadline is invalid.');
      }

      const dueDate =
        typeof values.dueDate === 'string' ? values.dueDate : undefined;
      const dueTime =
        typeof values.dueTime === 'string' ? values.dueTime : undefined;
      if (dueDate || dueTime) {
        const timeZone = await this.eventsService.getUserTimeZone(userId);
        const dateFailure = this.validateTaskDate(
          dueDate,
          dueTime,
          timeZone,
          new Date(),
        );
        if (dateFailure) return dateFailure;
      }

      const idempotencyKey = context?.clientMessageId
        ? createHash('sha256')
            .update(
              JSON.stringify([
                userId,
                context.clientMessageId,
                normalizeTitle(values.title),
                dueDate ?? null,
                dueTime ?? null,
              ]),
            )
            .digest('hex')
        : undefined;
      const task = await this.tasksService.create(
        userId,
        {
          title: values.title.trim(),
          ...(typeof values.description === 'string'
            ? { description: values.description }
            : {}),
          ...(values.priority === 'low' ||
          values.priority === 'medium' ||
          values.priority === 'high'
            ? { priority: values.priority }
            : {}),
          ...(dueDate ? { dueDate } : {}),
          ...(dueTime ? { dueTime } : {}),
        },
        idempotencyKey,
      );
      return success(publicTask(task as unknown as Record<string, unknown>));
    }

    if (name === 'update_task' || name === 'complete_task') {
      const allowed =
        name === 'complete_task'
          ? ['taskTitle', 'approved']
          : [
              'taskTitle',
              'title',
              'description',
              'completed',
              'priority',
              'dueDate',
              'dueTime',
              'approved',
            ];
      if (
        !onlyKeys(values, allowed) ||
        typeof values.taskTitle !== 'string' ||
        !values.taskTitle.trim()
      ) {
        return failure('INVALID_ARGUMENTS', 'Provide a task title.');
      }
      if (values.approved !== true) {
        return failure(
          'APPROVAL_REQUIRED',
          'The user must clearly request this task change.',
        );
      }
      const resolution = await this.resolveTask(userId, values.taskTitle);
      if (resolution.kind !== 'matched') {
        return this.taskResolutionFailure(resolution);
      }

      if (name === 'complete_task') {
        const task = await this.tasksService.update(
          userId,
          resolution.task.id,
          { completed: true },
        );
        return success(publicTask(task as unknown as Record<string, unknown>));
      }

      const patch: {
        title?: string;
        description?: string | null;
        completed?: boolean;
        priority?: 'low' | 'medium' | 'high';
        dueDate?: string | null;
        dueTime?: string | null;
      } = {};
      if (values.title !== undefined) {
        if (
          typeof values.title !== 'string' ||
          !values.title.trim() ||
          values.title.length > 200
        ) {
          return failure('INVALID_ARGUMENTS', 'The new task title is invalid.');
        }
        patch.title = values.title.trim();
      }
      if (values.description !== undefined) {
        if (
          values.description !== null &&
          (typeof values.description !== 'string' ||
            values.description.length > 2000)
        ) {
          return failure(
            'INVALID_ARGUMENTS',
            'The task description is invalid.',
          );
        }
        patch.description = values.description as string | null;
      }
      if (values.completed !== undefined) {
        if (typeof values.completed !== 'boolean') {
          return failure(
            'INVALID_ARGUMENTS',
            'The completed value is invalid.',
          );
        }
        patch.completed = values.completed;
      }
      if (values.priority !== undefined) {
        if (
          values.priority !== 'low' &&
          values.priority !== 'medium' &&
          values.priority !== 'high'
        ) {
          return failure('INVALID_ARGUMENTS', 'The task priority is invalid.');
        }
        patch.priority = values.priority as 'low' | 'medium' | 'high';
      }
      if (values.dueDate !== undefined) {
        if (
          values.dueDate !== null &&
          (typeof values.dueDate !== 'string' ||
            !this.isValidCalendarDate(values.dueDate))
        ) {
          return failure('INVALID_DATE', 'The task deadline is invalid.');
        }
        patch.dueDate = values.dueDate as string | null;
      }
      if (values.dueTime !== undefined) {
        if (
          values.dueTime !== null &&
          (typeof values.dueTime !== 'string' ||
            !this.isValidTime(values.dueTime))
        ) {
          return failure('INVALID_DATE', 'The task deadline time is invalid.');
        }
        patch.dueTime = values.dueTime as string | null;
      }
      if (Object.keys(patch).length === 0) {
        return failure('INVALID_ARGUMENTS', 'Provide a task field to update.');
      }

      if (patch.dueDate !== undefined || patch.dueTime !== undefined) {
        const date =
          patch.dueDate === undefined ? resolution.task.dueDate : patch.dueDate;
        const time =
          patch.dueDate === null && patch.dueTime === undefined
            ? null
            : patch.dueTime === undefined
              ? resolution.task.dueTime
              : patch.dueTime;
        const timeZone = await this.eventsService.getUserTimeZone(userId);
        const dateFailure = this.validateTaskDate(
          date ?? undefined,
          time ?? undefined,
          timeZone,
          new Date(),
        );
        if (dateFailure) return dateFailure;
      }
      const task = await this.tasksService.update(
        userId,
        resolution.task.id,
        patch,
      );
      return success(publicTask(task as unknown as Record<string, unknown>));
    }

    if (name === 'delete_task') {
      if (
        !onlyKeys(values, ['taskTitle']) ||
        typeof values.taskTitle !== 'string' ||
        !values.taskTitle.trim() ||
        values.taskTitle.length > 200
      ) {
        return failure(
          'INVALID_ARGUMENTS',
          'Provide the task title to delete.',
        );
      }
      const resolution = await this.resolveTask(userId, values.taskTitle);
      if (resolution.kind !== 'matched') {
        return this.taskResolutionFailure(resolution);
      }
      if (!context?.conversationId) {
        return failure(
          'CONFIRMATION_REQUIRED',
          `Please confirm that you want to delete "${resolution.task.title}".`,
          { title: resolution.task.title },
        );
      }
      const pending =
        await this.conversationsRepository.findPendingTaskDeletion(
          userId,
          context.conversationId,
        );
      const now = new Date();
      const pendingIsActive = Boolean(
        pending?.pendingTaskDeletionId &&
        pending.pendingTaskDeletionExpiresAt &&
        pending.pendingTaskDeletionExpiresAt > now,
      );
      if (
        pendingIsActive &&
        pending?.pendingTaskDeletionId === resolution.task.id &&
        isExplicitDeletionConfirmation(context.userMessage)
      ) {
        await this.tasksService.remove(userId, resolution.task.id);
        await this.conversationsRepository.clearPendingTaskDeletion(
          userId,
          context.conversationId,
        );
        return success({ title: resolution.task.title });
      }
      if (
        pendingIsActive &&
        isExplicitDeletionConfirmation(context.userMessage) &&
        pending?.pendingTaskDeletionId !== resolution.task.id
      ) {
        return failure(
          'CONFIRMATION_MISMATCH',
          'That confirmation does not apply to the selected task. Ask the user to confirm the intended task.',
        );
      }
      await this.conversationsRepository.setPendingTaskDeletion(
        userId,
        context.conversationId,
        resolution.task.id,
        new Date(now.getTime() + 5 * 60 * 1000),
      );
      return failure(
        'CONFIRMATION_REQUIRED',
        `Ask the user to confirm deletion of "${resolution.task.title}". Delete nothing until they confirm this exact task.`,
        { title: resolution.task.title },
      );
    }

    if (name === 'create_event') {
      if (
        !onlyKeys(values, [
          'title',
          'description',
          'startAt',
          'endAt',
          'approved',
        ]) ||
        values.approved !== true
      ) {
        return failure(
          'APPROVAL_REQUIRED',
          'Event creation requires a clear user request and valid event details.',
        );
      }
      if (
        typeof values.title !== 'string' ||
        !values.title.trim() ||
        values.title.length > 200 ||
        (values.description !== undefined &&
          (typeof values.description !== 'string' ||
            values.description.length > 2000))
      ) {
        return failure('INVALID_ARGUMENTS', 'The event details are invalid.');
      }
      if (
        typeof values.startAt !== 'string' ||
        !this.isValidLocalDateTime(values.startAt) ||
        typeof values.endAt !== 'string' ||
        !this.isValidLocalDateTime(values.endAt)
      ) {
        return failure('INVALID_DATE', 'The event date and time are invalid.');
      }
      const timeZone = await this.eventsService.getUserTimeZone(userId);
      const startAt = localDateTimeToDate(values.startAt, timeZone);
      const endAt = localDateTimeToDate(values.endAt, timeZone);
      if (startAt.getTime() <= Date.now() || endAt.getTime() <= Date.now()) {
        return failure(
          'INVALID_DATE',
          'Event dates and times must be in the future.',
        );
      }
      const result = await this.eventsService.create(userId, {
        title: values.title.trim(),
        ...(typeof values.description === 'string'
          ? { description: values.description }
          : {}),
        startAt: values.startAt,
        endAt: values.endAt,
      });
      if (!result.success) {
        return failure('SCHEDULE_CONFLICT', result.message, {
          conflicts: result.conflicts.map(({ title, startAt, endAt }) => ({
            title,
            startAt,
            endAt,
          })),
        });
      }
      return success(
        publicEvent(result.event as unknown as Record<string, unknown>),
      );
    }

    if (name === 'get_events') {
      if (
        !onlyKeys(values, ['startDate', 'endDate']) ||
        (values.startDate !== undefined &&
          (typeof values.startDate !== 'string' ||
            !this.isValidCalendarDate(values.startDate))) ||
        (values.endDate !== undefined &&
          (typeof values.endDate !== 'string' ||
            !this.isValidCalendarDate(values.endDate)))
      ) {
        return failure('INVALID_DATE', 'The event date range is invalid.');
      }
      const events = await this.eventsService.findAll(userId, {
        ...(typeof values.startDate === 'string'
          ? { startDate: values.startDate }
          : {}),
        ...(typeof values.endDate === 'string'
          ? { endDate: values.endDate }
          : {}),
      });
      return success({
        events: events.map((event) =>
          publicEvent(event as unknown as Record<string, unknown>),
        ),
      });
    }

    if (name === 'update_event') {
      if (
        !onlyKeys(values, [
          'eventTitle',
          'originalStartAt',
          'title',
          'description',
          'startAt',
          'endAt',
          'approved',
        ]) ||
        values.approved !== true ||
        typeof values.eventTitle !== 'string' ||
        !values.eventTitle.trim()
      ) {
        return failure(
          'INVALID_ARGUMENTS',
          'Identify the event by title and start time.',
        );
      }
      if (
        typeof values.originalStartAt !== 'string' ||
        !this.isValidLocalDateTime(values.originalStartAt)
      ) {
        return failure('INVALID_DATE', 'The original event time is invalid.');
      }
      if (
        (values.title !== undefined &&
          (typeof values.title !== 'string' ||
            !values.title.trim() ||
            values.title.length > 200)) ||
        (values.description !== undefined &&
          values.description !== null &&
          (typeof values.description !== 'string' ||
            values.description.length > 2000))
      ) {
        return failure('INVALID_ARGUMENTS', 'The event changes are invalid.');
      }
      if (
        (values.startAt !== undefined &&
          (typeof values.startAt !== 'string' ||
            !this.isValidLocalDateTime(values.startAt))) ||
        (values.endAt !== undefined &&
          (typeof values.endAt !== 'string' ||
            !this.isValidLocalDateTime(values.endAt)))
      ) {
        return failure('INVALID_DATE', 'The updated event time is invalid.');
      }
      const scheduleChanged =
        typeof values.startAt === 'string' || typeof values.endAt === 'string';
      if (scheduleChanged) {
        const timeZone = await this.eventsService.getUserTimeZone(userId);
        const existingEvent = await this.eventsService.findScheduledByReference(
          userId,
          values.eventTitle,
          values.originalStartAt,
        );
        const updatedStartAt =
          typeof values.startAt === 'string'
            ? localDateTimeToDate(values.startAt, timeZone)
            : existingEvent.startAt;
        const updatedEndAt =
          typeof values.endAt === 'string'
            ? localDateTimeToDate(values.endAt, timeZone)
            : existingEvent.endAt;
        if (
          updatedStartAt.getTime() <= Date.now() ||
          updatedEndAt.getTime() <= Date.now()
        ) {
          return failure(
            'INVALID_DATE',
            'Updated event dates and times must be in the future.',
          );
        }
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
        return failure(
          'INVALID_ARGUMENTS',
          'Provide an event field to update.',
        );
      }
      const result = await this.eventsService.updateByReference(
        userId,
        values.eventTitle,
        values.originalStartAt,
        update,
      );
      if (!result.success) {
        return failure('SCHEDULE_CONFLICT', result.message, {
          conflicts: result.conflicts.map(({ title, startAt, endAt }) => ({
            title,
            startAt,
            endAt,
          })),
        });
      }
      return success(
        publicEvent(result.event as unknown as Record<string, unknown>),
      );
    }

    if (name === 'cancel_event') {
      if (
        !onlyKeys(values, ['eventTitle', 'originalStartAt', 'approved']) ||
        values.approved !== true ||
        typeof values.eventTitle !== 'string' ||
        !values.eventTitle.trim() ||
        typeof values.originalStartAt !== 'string' ||
        !this.isValidLocalDateTime(values.originalStartAt)
      ) {
        return failure(
          'INVALID_ARGUMENTS',
          'Identify the event by title and start time.',
        );
      }
      const event = await this.eventsService.cancelByReference(
        userId,
        values.eventTitle,
        values.originalStartAt,
      );
      return success(publicEvent(event as unknown as Record<string, unknown>));
    }

    if (name === 'check_schedule') {
      if (
        !onlyKeys(values, ['startDate', 'endDate']) ||
        typeof values.startDate !== 'string' ||
        !this.isValidCalendarDate(values.startDate) ||
        typeof values.endDate !== 'string' ||
        !this.isValidCalendarDate(values.endDate) ||
        values.endDate < values.startDate
      ) {
        return failure('INVALID_DATE', 'The schedule date range is invalid.');
      }
      const result = await this.eventsService.getSchedule(userId, {
        startDate: values.startDate,
        endDate: values.endDate,
      });
      return success({
        timeZone: result.timeZone,
        events: result.events.map((event) =>
          publicEvent(event as unknown as Record<string, unknown>),
        ),
        tasks: result.tasks.map((task) =>
          publicTask(task as unknown as Record<string, unknown>),
        ),
      });
    }

    return failure('UNKNOWN_TOOL', 'That assistant action is not available.');
  }

  private async resolveTask(userId: string, title: string) {
    const tasks = await this.tasksService.findByTitle(userId, title);
    const exact = tasks.filter(
      (task) => normalizeTitle(task.title) === normalizeTitle(title),
    );
    if (exact.length === 1 && tasks.length === 1) {
      return { kind: 'matched' as const, task: exact[0]! };
    }
    if (exact.length > 1 || tasks.length > 0) {
      return {
        kind: 'ambiguous' as const,
        matches: tasks.slice(0, 5).map((task) => ({
          title: task.title,
          dueDate: task.dueDate,
          completed: task.completed,
        })),
      };
    }
    return { kind: 'missing' as const };
  }

  private taskResolutionFailure(
    resolution:
      | { kind: 'missing' }
      | {
          kind: 'ambiguous';
          matches: {
            title: string;
            dueDate: string | null;
            completed: boolean;
          }[];
        },
  ): ToolFailure {
    if (resolution.kind === 'missing') {
      return failure('NOT_FOUND', 'No matching task was found.');
    }
    return failure(
      'AMBIGUOUS_TASK',
      'More than one task may match. Ask the user which task they mean.',
      { matches: resolution.matches },
    );
  }

  private validateTaskDate(
    dueDate: string | undefined,
    dueTime: string | undefined,
    timeZone: string,
    now: Date,
  ): ToolFailure | null {
    if (!dueDate && dueTime) {
      return failure('INVALID_DATE', 'A task due time requires a due date.');
    }
    if (!dueDate) return null;
    if (!this.isValidCalendarDate(dueDate)) {
      return failure('INVALID_DATE', 'The task deadline date is invalid.');
    }
    if (!dueTime) {
      const today = dateToLocalDateTime(now, timeZone).slice(0, 10);
      return dueDate < today
        ? failure('INVALID_DATE', 'The task deadline cannot be in the past.')
        : null;
    }
    if (!this.isValidTime(dueTime)) {
      return failure('INVALID_DATE', 'The task deadline time is invalid.');
    }
    const instant = localDateTimeToDate(`${dueDate}T${dueTime}`, timeZone);
    return instant.getTime() <= now.getTime()
      ? failure('INVALID_DATE', 'The task deadline cannot be in the past.')
      : null;
  }

  private failureFor(error: unknown): ToolFailure {
    if (error instanceof NotFoundException) {
      return failure(
        'NOT_FOUND',
        error.message || 'The requested item was not found.',
      );
    }
    if (error instanceof BadRequestException) {
      const response = error.getResponse();
      const message =
        typeof response === 'string'
          ? response
          : response &&
              typeof response === 'object' &&
              'message' in response &&
              typeof response.message === 'string'
            ? response.message
            : 'The requested details are invalid.';
      return failure(
        /past|date|time zone|local time/i.test(message)
          ? 'INVALID_DATE'
          : 'INVALID_ARGUMENTS',
        message,
      );
    }
    if (error instanceof HttpException) {
      return failure(
        `REQUEST_FAILED_${error.getStatus()}`,
        'The request could not be completed.',
      );
    }
    return failure(
      'INTERNAL_ERROR',
      'The request could not be completed due to an internal error.',
    );
  }

  private isValidLocalDateTime(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
    const [date, time] = value.split('T');
    return Boolean(
      date && time && this.isValidCalendarDate(date) && this.isValidTime(time),
    );
  }

  private isValidTime(value: string) {
    return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  private isValidCalendarDate(value: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1 || month < 1 || month > 12) return false;
    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysInMonth = [
      31,
      leapYear ? 29 : 28,
      31,
      30,
      31,
      30,
      31,
      31,
      30,
      31,
      30,
      31,
    ];
    return day >= 1 && day <= (daysInMonth[month - 1] ?? 0);
  }
}
