import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { MessagesRepository } from './messages.repository.js';

describe('MessagesRepository', () => {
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
