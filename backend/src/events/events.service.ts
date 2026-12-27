import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { TasksService } from '../tasks/tasks.service.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { ListEventsQueryDto } from './dto/list-events-query.dto.js';
import { ScheduleQueryDto } from './dto/schedule-query.dto.js';
import { UpdateEventDto } from './dto/update-event.dto.js';
import { EventsRepository } from './events.repository.js';
import {
  dateAtLocalMidnight,
  localDateTimeToDate,
  nextCalendarDate,
} from './time-zone.js';

const CONFLICT_MESSAGE = 'This time overlaps with an existing event.';

@Injectable()
export class EventsService {
  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly tasksService: TasksService,
  ) {}

  async getUserTimeZone(userId: string) {
    const timeZone = await this.eventsRepository.findUserTimeZone(userId);
    if (!timeZone) throw new NotFoundException('User not found');
    return timeZone;
  }

  async create(userId: string, data: CreateEventDto) {
    if (!data.title.trim()) {
      throw new BadRequestException('Event title is required');
    }
    const timeZone = await this.getUserTimeZone(userId);
    const startAt = localDateTimeToDate(data.startAt, timeZone);
    const endAt = localDateTimeToDate(data.endAt, timeZone);
    this.assertValidRange(startAt, endAt);

    const result = await this.eventsRepository.createIfAvailable(userId, {
      title: data.title.trim(),
      description: data.description,
      startAt,
      endAt,
    });
    if (result.conflicts.length > 0) {
      return this.conflictResult(result.conflicts);
    }
    return { success: true as const, event: result.event };
  }

  async findAll(userId: string, query: ListEventsQueryDto = {}) {
    const timeZone = await this.getUserTimeZone(userId);
    if (query.startDate === undefined && query.endDate === undefined) {
      return this.eventsRepository.findAll(userId);
    }

    const startDate = query.startDate ?? query.endDate;
    const endDate = query.endDate ?? query.startDate;
    if (!startDate || !endDate || endDate < startDate) {
      throw new BadRequestException('Invalid event date range');
    }
    return this.eventsRepository.findAll(userId, {
      startAt: dateAtLocalMidnight(startDate, timeZone),
      endAt: dateAtLocalMidnight(nextCalendarDate(endDate), timeZone),
    });
  }

  findScheduled(userId: string) {
    return this.eventsRepository.findAll(userId, undefined, true);
  }

  findActiveForPlanned(userId: string, now: Date) {
    return this.eventsRepository.findActiveForPlanned(userId, now);
  }

  findActivityForPlanned(
    userId: string,
    now: Date,
    options: { skip: number; take: number },
  ) {
    return this.eventsRepository.findActivityForPlanned(userId, now, options);
  }

  async findById(userId: string, id: string) {
    const event = await this.eventsRepository.findById(userId, id);
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  async update(userId: string, id: string, data: UpdateEventDto) {
    if (data.title !== undefined && !data.title.trim()) {
      throw new BadRequestException('Event title is required');
    }
    const current = await this.eventsRepository.findById(userId, id);
    if (!current) throw new NotFoundException('Event not found');
    if (data.status !== undefined) {
      if (current.status !== 'scheduled') {
        throw new BadRequestException('Invalid event status transition');
      }
      if (
        (data.status === 'completed' || data.status === 'missed') &&
        current.endAt > new Date()
      ) {
        throw new BadRequestException(
          'An event can only be completed or marked missed after it ends',
        );
      }
    }

    const timeZone = await this.getUserTimeZone(userId);
    const startAt =
      data.startAt === undefined
        ? current.startAt
        : localDateTimeToDate(data.startAt, timeZone);
    const endAt =
      data.endAt === undefined
        ? current.endAt
        : localDateTimeToDate(data.endAt, timeZone);
    this.assertValidRange(startAt, endAt);

    const result = await this.eventsRepository.updateIfAvailable(userId, id, {
      title: data.title?.trim() ?? current.title,
      description:
        data.description === undefined ? current.description : data.description,
      startAt,
      endAt,
      ...(data.status === undefined ? {} : { status: data.status }),
    });
    if (!result) throw new NotFoundException('Event not found');
    if (result.conflicts.length > 0) {
      return this.conflictResult(result.conflicts);
    }
    return { success: true as const, event: result.event };
  }

  async updateByReference(
    userId: string,
    title: string,
    originalStartAt: string,
    data: UpdateEventDto,
  ) {
    const event = await this.findScheduledByReference(
      userId,
      title,
      originalStartAt,
    );
    return this.update(userId, event.id, data);
  }

  async findScheduledByReference(
    userId: string,
    title: string,
    originalStartAt: string,
  ) {
    const timeZone = await this.getUserTimeZone(userId);
    const originalStart = localDateTimeToDate(originalStartAt, timeZone);
    const event = await this.eventsRepository.findScheduledByTitleAndStart(
      userId,
      title.trim(),
      originalStart,
    );
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  async cancel(userId: string, id: string) {
    const current = await this.eventsRepository.findById(userId, id);
    if (!current) throw new NotFoundException('Event not found');
    if (current.status !== 'scheduled') {
      throw new BadRequestException('Only scheduled events can be cancelled');
    }
    try {
      return await this.eventsRepository.cancel(userId, id);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Event not found');
      }
      throw error;
    }
  }

  async cancelByReference(userId: string, title: string, startAt: string) {
    const event = await this.findScheduledByReference(userId, title, startAt);
    return this.cancel(userId, event.id);
  }

  async getSchedule(userId: string, query: ScheduleQueryDto) {
    if (query.endDate < query.startDate) {
      throw new BadRequestException('Invalid schedule date range');
    }
    const timeZone = await this.getUserTimeZone(userId);
    const startAt = dateAtLocalMidnight(query.startDate, timeZone);
    const endAt = dateAtLocalMidnight(
      nextCalendarDate(query.endDate),
      timeZone,
    );
    const [events, tasks] = await Promise.all([
      this.eventsRepository.findAll(userId, { startAt, endAt }, true),
      this.tasksService.findDueInRange(userId, query.startDate, query.endDate),
    ]);

    return {
      timeZone,
      events,
      tasks,
    };
  }

  private assertValidRange(startAt: Date, endAt: Date) {
    if (endAt <= startAt) {
      throw new BadRequestException('Event end time must be after start time');
    }
  }

  private conflictResult(
    conflicts: { id: string; title: string; startAt: Date; endAt: Date }[],
  ) {
    return {
      success: false as const,
      code: 'SCHEDULE_CONFLICT' as const,
      message: CONFLICT_MESSAGE,
      conflicts: conflicts.map((event) => ({
        id: event.id,
        title: event.title,
        startAt: event.startAt.toISOString(),
        endAt: event.endAt.toISOString(),
      })),
    };
  }
}
