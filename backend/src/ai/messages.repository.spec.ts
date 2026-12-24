import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { MessagesRepository } from './messages.repository.js';

describe('MessagesRepository', () => {
  it("finds messages for an idempotent request only in the user's conversations", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const module = await Test.createTestingModule({
      providers: [
        MessagesRepository,
        {
          provide: PrismaService,
          useValue: { message: { findMany } },
        },
      ],
    }).compile();
    const repository = module.get<MessagesRepository>(MessagesRepository);

    await repository.findByClientMessageId(
      'user_123',
      '4f845c5c-19db-4eaf-bf35-4cc7c09832d7',
    );

    expect(findMany).toHaveBeenCalledWith({
      where: {
        clientMessageId: '4f845c5c-19db-4eaf-bf35-4cc7c09832d7',
        conversation: { is: { userId: 'user_123' } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  });

  it('returns only the latest messages in chronological order', async () => {
    const newestFirst = [
      { id: 'message_3', role: 'user', content: 'Latest turn' },
      { id: 'message_2', role: 'assistant', content: 'Earlier reply' },
    ];
    const findMany = vi.fn().mockResolvedValue(newestFirst);
    const module = await Test.createTestingModule({
      providers: [
        MessagesRepository,
        {
          provide: PrismaService,
          useValue: { message: { findMany } },
        },
      ],
    }).compile();
    const repository = module.get<MessagesRepository>(MessagesRepository);

    await expect(
      repository.findByConversation('conversation_123', 2),
    ).resolves.toEqual([...newestFirst].reverse());
    expect(findMany).toHaveBeenCalledWith({
      where: { conversationId: 'conversation_123' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 2,
    });
  });
});
