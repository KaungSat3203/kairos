import { Test, TestingModule } from '@nestjs/testing';
import { AiService } from './ai.service.js';
import { OpenAiProvider } from './openai.provider.js';
import { ConversationsRepository } from './conversations.repository.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { MessagesRepository } from './messages.repository.js';
import { AiToolRegistry } from './ai-tool.registry.js';

describe('AiService', () => {
  it('delegates chat requests to the configured provider', async () => {
    const openAiProvider = {
      chat: vi.fn().mockResolvedValue({ reply: 'Here is my response.' }),
    };
    const conversationsRepository = {
      create: vi.fn().mockResolvedValue({
        id: 'conversation_123',
        title: 'Organize my tasks',
      }),
      findAll: vi.fn(),
      findById: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
    };
    const messagesRepository = {
      create: vi.fn().mockResolvedValue({ id: 'message_123' }),
      findByConversation: vi.fn(),
    };
    const aiToolRegistry = {
      definitions: vi.fn().mockReturnValue([]),
      execute: vi.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: openAiProvider },
        {
          provide: ConversationsRepository,
          useValue: conversationsRepository,
        },
        { provide: MessagesRepository, useValue: messagesRepository },
        { provide: AiToolRegistry, useValue: aiToolRegistry },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.chat('user_123', 'Organize my tasks'),
    ).resolves.toEqual({
      conversationId: 'conversation_123',
      reply: 'Here is my response.',
    });
    expect(openAiProvider.chat).toHaveBeenCalledWith(
      'user_123',
      'Organize my tasks',
      expect.any(Array),
      expect.any(Function),
    );
    expect(messagesRepository.create).toHaveBeenNthCalledWith(
      1,
      'conversation_123',
      'user',
      'Organize my tasks',
    );
    expect(messagesRepository.create).toHaveBeenNthCalledWith(
      2,
      'conversation_123',
      'assistant',
      'Here is my response.',
    );
  });

  it('creates and lists owner-scoped conversations', async () => {
    const conversationsRepository = {
      create: vi.fn().mockResolvedValue({
        id: 'conversation_123',
        title: 'Daily plan',
      }),
      findAll: vi
        .fn()
        .mockResolvedValue([{ id: 'conversation_123', title: 'Daily plan' }]),
      findById: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: { chat: vi.fn() } },
        {
          provide: ConversationsRepository,
          useValue: conversationsRepository,
        },
        {
          provide: MessagesRepository,
          useValue: { create: vi.fn(), findByConversation: vi.fn() },
        },
        {
          provide: AiToolRegistry,
          useValue: {
            definitions: vi.fn().mockReturnValue([]),
            execute: vi.fn(),
          },
        },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.createConversation('user_123', '  Daily plan  '),
    ).resolves.toMatchObject({ title: 'Daily plan' });
    expect(conversationsRepository.create).toHaveBeenCalledWith(
      'user_123',
      'Daily plan',
    );

    await expect(service.findConversations('user_123')).resolves.toHaveLength(
      1,
    );
    expect(conversationsRepository.findAll).toHaveBeenCalledWith('user_123');
  });

  it('maps missing conversation reads and deletes to 404', async () => {
    const conversationsRepository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn().mockResolvedValue(null),
      delete: vi.fn().mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Record not found', {
          code: 'P2025',
          clientVersion: 'test',
        }),
      ),
      update: vi.fn().mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Record not found', {
          code: 'P2025',
          clientVersion: 'test',
        }),
      ),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: { chat: vi.fn() } },
        {
          provide: ConversationsRepository,
          useValue: conversationsRepository,
        },
        {
          provide: MessagesRepository,
          useValue: { create: vi.fn(), findByConversation: vi.fn() },
        },
        {
          provide: AiToolRegistry,
          useValue: {
            definitions: vi.fn().mockReturnValue([]),
            execute: vi.fn(),
          },
        },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.findConversation('user_123', 'missing'),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.deleteConversation('user_123', 'missing'),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.updateConversation('user_123', 'missing', { title: 'Renamed' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('updates conversation titles and pin state for the owner', async () => {
    const updatedConversation = {
      id: 'conversation_123',
      title: 'Renamed conversation',
      isPinned: true,
    };
    const conversationsRepository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn(),
      delete: vi.fn(),
      update: vi.fn().mockResolvedValue(updatedConversation),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: { chat: vi.fn() } },
        {
          provide: ConversationsRepository,
          useValue: conversationsRepository,
        },
        {
          provide: MessagesRepository,
          useValue: { create: vi.fn(), findByConversation: vi.fn() },
        },
        {
          provide: AiToolRegistry,
          useValue: {
            definitions: vi.fn().mockReturnValue([]),
            execute: vi.fn(),
          },
        },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.updateConversation('user_123', 'conversation_123', {
        title: '  Renamed conversation  ',
        isPinned: true,
      }),
    ).resolves.toBe(updatedConversation);
    expect(conversationsRepository.update).toHaveBeenCalledWith(
      'user_123',
      'conversation_123',
      { title: 'Renamed conversation', isPinned: true },
    );
  });

  it('rejects empty conversation updates', async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: { chat: vi.fn() } },
        {
          provide: ConversationsRepository,
          useValue: {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            delete: vi.fn(),
            update: vi.fn(),
          },
        },
        {
          provide: MessagesRepository,
          useValue: { create: vi.fn(), findByConversation: vi.fn() },
        },
        {
          provide: AiToolRegistry,
          useValue: {
            definitions: vi.fn().mockReturnValue([]),
            execute: vi.fn(),
          },
        },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.updateConversation('user_123', 'conversation_123', {}),
    ).rejects.toThrow(BadRequestException);
  });
});
