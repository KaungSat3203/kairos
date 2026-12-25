import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type EventWriteData = {
  title: string;
  description?: string | null;
  startAt: Date;
  endAt: Date;
  status?: 'scheduled' | 'cancelled' | 'completed' | 'missed';
};

@Injectable()
export class EventsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findUserTimeZone(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timeZone: true },
    });
    return user?.timeZone ?? null;
  }

  findAll(
    userId: string,
    range?: { startAt: Date; endAt: Date },
    scheduledOnly = false,
  ) {
    return this.prisma.event.findMany({
      where: {
        userId,
        ...(scheduledOnly ? { status: 'scheduled' as const } : {}),
        ...(range
          ? {
              startAt: { lt: range.endAt },
              endAt: { gt: range.startAt },
            }
          : {}),
      },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    });
  }

  findById(userId: string, id: string) {
    return this.prisma.event.findUnique({ where: { id, userId } });
  }

  findScheduledByTitleAndStart(userId: string, title: string, startAt: Date) {
    return this.prisma.event.findFirst({
      where: { userId, title, startAt, status: 'scheduled' },
    });
  }

  findActiveForPlanned(userId: string, now: Date) {
    return this.prisma.event.findMany({
      where: { userId, status: 'scheduled', endAt: { gt: now } },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    });
  }

  async findActivityForPlanned(
    userId: string,
    now: Date,
    options: { skip: number; take: number },
  ) {
    const where: Prisma.EventWhereInput = {
      userId,
      OR: [{ endAt: { lte: now } }, { status: 'cancelled' }],
    };
    const [events, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        skip: options.skip,
        take: options.take,
        orderBy: [{ endAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.event.count({ where }),
    ]);
    return { data: events, total };
  }

  createIfAvailable(userId: string, data: EventWriteData) {
    return this.prisma.$transaction(async (transaction) => {
      await this.acquireScheduleLock(transaction, userId);
      const conflicts = await this.findConflicts(
        transaction,
        userId,
        data.startAt,
        data.endAt,
      );
      if (conflicts.length > 0) return { event: null, conflicts };

      const event = await transaction.event.create({
        data: { ...data, userId },
      });
      return { event, conflicts: [] };
    });
  }

  updateIfAvailable(userId: string, id: string, data: EventWriteData) {
    return this.prisma.$transaction(async (transaction) => {
      await this.acquireScheduleLock(transaction, userId);
      const current = await transaction.event.findUnique({
        where: { id, userId },
      });
      if (!current) return null;
      if (current.status !== 'scheduled') return null;

      const scheduleChanged =
        current.startAt.getTime() !== data.startAt.getTime() ||
        current.endAt.getTime() !== data.endAt.getTime();
      if (current.status === 'scheduled' && scheduleChanged) {
        const conflicts = await this.findConflicts(
          transaction,
          userId,
          data.startAt,
          data.endAt,
          id,
        );
        if (conflicts.length > 0) return { event: null, conflicts };
      }

      const event = await transaction.event.update({
        where: { id, userId },
        data,
      });
      return { event, conflicts: [] };
    });
  }

  cancel(userId: string, id: string) {
    return this.prisma.event.update({
      where: { id, userId, status: 'scheduled' },
      data: { status: 'cancelled' },
    });
  }

  private async acquireScheduleLock(
    transaction: Prisma.TransactionClient,
    userId: string,
  ) {
    await transaction.$queryRaw`
      WITH schedule_lock AS MATERIALIZED (
        SELECT pg_advisory_xact_lock(hashtext(${userId}))
      )
      SELECT 1 AS locked
      FROM schedule_lock
    `;
  }

  private findConflicts(
    transaction: Prisma.TransactionClient,
    userId: string,
    startAt: Date,
    endAt: Date,
    excludeId?: string,
  ) {
    return transaction.event.findMany({
      where: {
        userId,
        status: 'scheduled',
        startAt: { lt: endAt },
        endAt: { gt: startAt },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      select: { id: true, title: true, startAt: true, endAt: true },
    });
  }
}
