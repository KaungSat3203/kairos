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
      orderBy: [
        { isPinned: 'desc' },
        { updatedAt: 'desc' },
        { id: 'desc' },
      ],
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
}
