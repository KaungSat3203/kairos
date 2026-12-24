import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { MessageRole } from '../generated/prisma/client.js';

@Injectable()
export class MessagesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    conversationId: string,
    role: MessageRole,
    content: string,
    clientMessageId?: string,
  ) {
    return this.prisma.$transaction(async (prisma) => {
      const message = await prisma.message.create({
        data: {
          conversationId,
          role,
          content,
          ...(clientMessageId ? { clientMessageId } : {}),
        },
      });
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      });
      return message;
    });
  }

  findByClientMessageId(userId: string, clientMessageId: string) {
    return this.prisma.message.findMany({
      where: {
        clientMessageId,
        conversation: { is: { userId } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async findByConversation(conversationId: string, limit: number) {
    const messages = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return messages.reverse();
  }
}
