import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ConversationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, title: string) {
    return this.prisma.conversation.create({
      data: { userId, title },
    });
  }

  findAll(userId: string) {
    return this.prisma.conversation.findMany({
      where: { userId },
      orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }],
    });
  }

  findById(userId: string, id: string) {
    return this.prisma.conversation.findUnique({
      where: { id, userId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
  }

  delete(userId: string, id: string) {
    return this.prisma.conversation.delete({
      where: { id, userId },
    });
  }

  update(
    userId: string,
    id: string,
    data: { title?: string; isPinned?: boolean },
  ) {
    return this.prisma.conversation.update({
      where: { id, userId },
      data,
    });
  }

  findPendingTaskDeletion(userId: string, id: string) {
    return this.prisma.conversation.findUnique({
      where: { id, userId },
      select: {
        pendingTaskDeletionId: true,
        pendingTaskDeletionExpiresAt: true,
      },
    });
  }

  setPendingTaskDeletion(
    userId: string,
    id: string,
    taskId: string,
    expiresAt: Date,
  ) {
    return this.prisma.conversation.update({
      where: { id, userId },
      data: {
        pendingTaskDeletionId: taskId,
        pendingTaskDeletionExpiresAt: expiresAt,
      },
    });
  }

  clearPendingTaskDeletion(userId: string, id: string, taskId?: string) {
    return this.prisma.conversation.updateMany({
      where: {
        id,
        userId,
        ...(taskId ? { pendingTaskDeletionId: taskId } : {}),
      },
      data: {
        pendingTaskDeletionId: null,
        pendingTaskDeletionExpiresAt: null,
      },
    });
  }

  expirePendingTaskDeletion(
    userId: string,
    id: string,
    taskId: string,
    now: Date,
  ) {
    return this.prisma.conversation.updateMany({
      where: {
        id,
        userId,
        pendingTaskDeletionId: taskId,
        OR: [
          { pendingTaskDeletionExpiresAt: null },
          { pendingTaskDeletionExpiresAt: { lte: now } },
        ],
      },
      data: {
        pendingTaskDeletionId: null,
        pendingTaskDeletionExpiresAt: null,
      },
    });
  }

  confirmPendingTaskDeletion(
    userId: string,
    id: string,
    taskId: string,
    now: Date,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      const claimed = await transaction.conversation.updateMany({
        where: {
          id,
          userId,
          pendingTaskDeletionId: taskId,
          pendingTaskDeletionExpiresAt: { gt: now },
        },
        data: {
          pendingTaskDeletionId: null,
          pendingTaskDeletionExpiresAt: null,
        },
      });
      if (claimed.count !== 1) return { status: 'not_pending' as const };

      const task = await transaction.task.findFirst({
        where: { id: taskId, userId },
        select: { title: true },
      });
      if (!task) return { status: 'task_not_found' as const };

      const deleted = await transaction.task.deleteMany({
        where: { id: taskId, userId },
      });
      return deleted.count === 1
        ? { status: 'deleted' as const, title: task.title }
        : { status: 'task_not_found' as const };
    });
  }
}
