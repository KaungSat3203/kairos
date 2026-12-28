import { Test, TestingModule } from '@nestjs/testing';
import { AiService } from './ai.service.js';
import { OpenAiProvider } from './openai.provider.js';
import { ConversationsRepository } from './conversations.repository.js';
import { Prisma } from '../generated/prisma/client.js';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MessagesRepository } from './messages.repository.js';
import { AiToolRegistry } from './ai-tool.registry.js';
import { UsersRepository } from '../auth/users.repository.js';

async function createDeletionConfirmationHarness({
  pending,
  deletionResult = { status: 'deleted', title: 'Prepare for interview' },
}: {
  pending: {
    pendingTaskDeletionId: string | null;
    pendingTaskDeletionExpiresAt: Date | null;
  } | null;
  deletionResult?: {
    status: 'deleted' | 'task_not_found' | 'not_pending';
    title?: string;
  };
}) {
  const openAiProvider = { chat: vi.fn() };
  const conversationsRepository = {
    findById: vi.fn().mockResolvedValue({ id: 'conversation_123' }),
    findPendingTaskDeletion: vi.fn().mockResolvedValue(pending),
    expirePendingTaskDeletion: vi.fn().mockResolvedValue({ count: 1 }),
    clearPendingTaskDeletion: vi.fn().mockResolvedValue({ count: 1 }),
    confirmPendingTaskDeletion: vi.fn().mockResolvedValue(deletionResult),
  };
  const messagesRepository = {
    create: vi.fn().mockResolvedValue({ id: 'message_123' }),
    findByClientMessageId: vi.fn().mockResolvedValue([]),
    findByConversation: vi.fn(),
  };
  const module = await Test.createTestingModule({
    providers: [
      AiService,
      { provide: OpenAiProvider, useValue: openAiProvider },
      {
        provide: ConversationsRepository,
        useValue: conversationsRepository,
      },
      { provide: MessagesRepository, useValue: messagesRepository },
      {
        provide: AiToolRegistry,
        useValue: { definitions: vi.fn(), execute: vi.fn() },
      },
      {
        provide: UsersRepository,
        useValue: { findAssistantContext: vi.fn() },
      },
    ],
  }).compile();
  return {
    service: module.get<AiService>(AiService),
    openAiProvider,
    conversationsRepository,
    messagesRepository,
  };
}

describe('AiService', () => {
  beforeEach(() => {
    delete process.env.AI_CONVERSATION_HISTORY_LIMIT;
  });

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
      findPendingTaskDeletion: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
      update: vi.fn(),
    };
    const messagesRepository = {
      create: vi.fn().mockResolvedValue({ id: 'message_123' }),
      findByClientMessageId: vi.fn().mockResolvedValue([]),
      findByConversation: vi
        .fn()
        .mockResolvedValue([{ role: 'user', content: 'Organize my tasks' }]),
    };
    const aiToolRegistry = {
      definitions: vi.fn().mockReturnValue([]),
      execute: vi.fn(),
    };
    const usersRepository = {
      findAssistantContext: vi.fn().mockResolvedValue({
        timeZone: 'UTC',
        aiName: 'Friday',
        assistantPersonality: 'friendly',
        assistantResponseStyle: 'balanced',
        assistantLanguage: 'English',
        timeFormat: 'twelve_hour',
        dateFormat: 'month_day_year',
      }),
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
        { provide: UsersRepository, useValue: usersRepository },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.chat(
        'user_123',
        'Organize my tasks',
        undefined,
        '4f845c5c-19db-4eaf-bf35-4cc7c09832d7',
      ),
    ).resolves.toEqual({
      conversationId: 'conversation_123',
      reply: 'Here is my response.',
    });
    expect(openAiProvider.chat).toHaveBeenCalledWith(
      'user_123',
      [{ role: 'user', content: 'Organize my tasks' }],
      expect.any(Array),
      expect.any(Function),
      'UTC',
      'Friday',
      {
        personality: 'friendly',
        responseStyle: 'balanced',
        language: 'English',
        timeFormat: 'twelve_hour',
        dateFormat: 'month_day_year',
      },
    );
    expect(usersRepository.findAssistantContext).toHaveBeenCalledWith(
      'user_123',
    );
    expect(messagesRepository.findByConversation).toHaveBeenCalledWith(
      'conversation_123',
      12,
    );
    expect(messagesRepository.create).toHaveBeenNthCalledWith(
      1,
      'conversation_123',
      'user',
      'Organize my tasks',
      '4f845c5c-19db-4eaf-bf35-4cc7c09832d7',
    );
    expect(messagesRepository.create).toHaveBeenNthCalledWith(
      2,
      'conversation_123',
      'assistant',
      'Here is my response.',
      '4f845c5c-19db-4eaf-bf35-4cc7c09832d7',
    );
  });

  it('returns an existing reply when a completed chat request is retried', async () => {
    const openAiProvider = { chat: vi.fn() };
    const conversationsRepository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn().mockResolvedValue({ id: 'conversation_123' }),
      findPendingTaskDeletion: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
      update: vi.fn(),
    };
    const messagesRepository = {
      create: vi.fn(),
      findByClientMessageId: vi.fn().mockResolvedValue([
        {
          conversationId: 'conversation_123',
          role: 'user',
          content: 'Organize my tasks',
        },
        {
          conversationId: 'conversation_123',
          role: 'assistant',
          content: 'Here is my response.',
        },
      ]),
      findByConversation: vi.fn(),
    };
    const module = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: openAiProvider },
        {
          provide: ConversationsRepository,
          useValue: conversationsRepository,
        },
        { provide: MessagesRepository, useValue: messagesRepository },
        {
          provide: AiToolRegistry,
          useValue: { definitions: vi.fn(), execute: vi.fn() },
        },
        {
          provide: UsersRepository,
          useValue: { findAssistantContext: vi.fn() },
        },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.chat(
        'user_123',
        'Organize my tasks',
        undefined,
        '4f845c5c-19db-4eaf-bf35-4cc7c09832d7',
      ),
    ).resolves.toEqual({
      conversationId: 'conversation_123',
      reply: 'Here is my response.',
    });
    expect(messagesRepository.create).not.toHaveBeenCalled();
    expect(openAiProvider.chat).not.toHaveBeenCalled();
  });

  it('reuses the persisted user message when retrying a failed AI request', async () => {
    const clientMessageId = '4f845c5c-19db-4eaf-bf35-4cc7c09832d7';
    const openAiProvider = {
      chat: vi.fn().mockResolvedValue({ reply: 'Here is my response.' }),
    };
    const messagesRepository = {
      create: vi.fn().mockResolvedValue({ id: 'assistant_message' }),
      findByClientMessageId: vi.fn().mockResolvedValue([
        {
          conversationId: 'conversation_123',
          role: 'user',
          content: 'Organize my tasks',
        },
      ]),
      findByConversation: vi
        .fn()
        .mockResolvedValue([{ role: 'user', content: 'Organize my tasks' }]),
    };
    const module = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: openAiProvider },
        {
          provide: ConversationsRepository,
          useValue: {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn().mockResolvedValue({ id: 'conversation_123' }),
            findPendingTaskDeletion: vi.fn().mockResolvedValue(null),
            delete: vi.fn(),
            update: vi.fn(),
          },
        },
        { provide: MessagesRepository, useValue: messagesRepository },
        {
          provide: AiToolRegistry,
          useValue: {
            definitions: vi.fn().mockReturnValue([]),
            execute: vi.fn(),
          },
        },
        {
          provide: UsersRepository,
          useValue: {
            findAssistantContext: vi
              .fn()
              .mockResolvedValue({ timeZone: 'UTC', aiName: 'Friday' }),
          },
        },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.chat('user_123', 'Organize my tasks', undefined, clientMessageId),
    ).resolves.toEqual({
      conversationId: 'conversation_123',
      reply: 'Here is my response.',
    });
    expect(messagesRepository.create).toHaveBeenCalledOnce();
    expect(messagesRepository.create).toHaveBeenCalledWith(
      'conversation_123',
      'assistant',
      'Here is my response.',
      clientMessageId,
    );
    expect(openAiProvider.chat).toHaveBeenCalledOnce();
  });

  it.each(['yes', 'yeah', 'ok', 'okay', 'confirm', 'go ahead'])(
    'deterministically deletes the pending task after an affirmative "%s"',
    async (message) => {
      const { service, openAiProvider, conversationsRepository } =
        await createDeletionConfirmationHarness({
          pending: {
            pendingTaskDeletionId: 'task_123',
            pendingTaskDeletionExpiresAt: new Date(Date.now() + 60_000),
          },
        });

      await expect(
        service.chat('user_123', message, 'conversation_123'),
      ).resolves.toEqual({
        conversationId: 'conversation_123',
        reply: 'Deleted the task “Prepare for interview”.',
      });

      expect(
        conversationsRepository.confirmPendingTaskDeletion,
      ).toHaveBeenCalledWith(
        'user_123',
        'conversation_123',
        'task_123',
        expect.any(Date),
      );
      expect(openAiProvider.chat).not.toHaveBeenCalled();
    },
  );

  it.each(['no', 'cancel', "don't", 'keep it'])(
    'cancels the pending task deletion after "%s"',
    async (message) => {
      const { service, openAiProvider, conversationsRepository } =
        await createDeletionConfirmationHarness({
          pending: {
            pendingTaskDeletionId: 'task_123',
            pendingTaskDeletionExpiresAt: new Date(Date.now() + 60_000),
          },
        });

      await expect(
        service.chat('user_123', message, 'conversation_123'),
      ).resolves.toEqual({
        conversationId: 'conversation_123',
        reply: 'Okay, I’ll keep the task. The deletion was canceled.',
      });

      expect(
        conversationsRepository.clearPendingTaskDeletion,
      ).toHaveBeenCalledWith('user_123', 'conversation_123', 'task_123');
      expect(
        conversationsRepository.confirmPendingTaskDeletion,
      ).not.toHaveBeenCalled();
      expect(openAiProvider.chat).not.toHaveBeenCalled();
    },
  );

  it('keeps waiting for a clear answer when confirmation is ambiguous', async () => {
    const { service, openAiProvider, conversationsRepository } =
      await createDeletionConfirmationHarness({
        pending: {
          pendingTaskDeletionId: 'task_123',
          pendingTaskDeletionExpiresAt: new Date(Date.now() + 60_000),
        },
      });

    await expect(
      service.chat('user_123', 'maybe later', 'conversation_123'),
    ).resolves.toEqual({
      conversationId: 'conversation_123',
      reply:
        'I’m still waiting for your confirmation to delete the task. Reply yes to delete it, or no to keep it.',
    });

    expect(
      conversationsRepository.clearPendingTaskDeletion,
    ).not.toHaveBeenCalled();
    expect(
      conversationsRepository.confirmPendingTaskDeletion,
    ).not.toHaveBeenCalled();
    expect(openAiProvider.chat).not.toHaveBeenCalled();
  });

  it('expires stale confirmations without attempting deletion', async () => {
    const expiredAt = new Date(Date.now() - 1_000);
    const { service, openAiProvider, conversationsRepository } =
      await createDeletionConfirmationHarness({
        pending: {
          pendingTaskDeletionId: 'task_123',
          pendingTaskDeletionExpiresAt: expiredAt,
        },
      });

    await expect(
      service.chat('user_123', 'yes', 'conversation_123'),
    ).resolves.toEqual({
      conversationId: 'conversation_123',
      reply:
        'That deletion confirmation has expired. If you still want to delete the task, please ask me again.',
    });

    expect(
      conversationsRepository.expirePendingTaskDeletion,
    ).toHaveBeenCalledWith(
      'user_123',
      'conversation_123',
      'task_123',
      expect.any(Date),
    );
    expect(
      conversationsRepository.confirmPendingTaskDeletion,
    ).not.toHaveBeenCalled();
    expect(openAiProvider.chat).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'a follow-up referring to an earlier message',
      currentMessage: 'Can you make that shorter?',
      history: [
        { role: 'user' as const, content: 'Write a note about the meeting.' },
        { role: 'assistant' as const, content: 'The meeting went well.' },
        { role: 'user' as const, content: 'Can you make that shorter?' },
      ],
    },
    {
      label: 'translation of text supplied earlier',
      currentMessage: 'Translate the previous paragraph into Burmese.',
      history: [
        {
          role: 'user' as const,
          content: 'The team will meet again next week to review the plan.',
        },
        {
          role: 'assistant' as const,
          content: 'Understood. I can help with that paragraph.',
        },
        {
          role: 'user' as const,
          content: 'Translate the previous paragraph into Burmese.',
        },
      ],
    },
    {
      label: 'a summary request about an earlier conversation',
      currentMessage: 'Summarize what we decided.',
      history: [
        {
          role: 'user' as const,
          content: 'We will launch on Friday and notify the team on Thursday.',
        },
        {
          role: 'assistant' as const,
          content: 'I have noted the launch and notification dates.',
        },
        {
          role: 'user' as const,
          content: 'Summarize what we decided.',
        },
      ],
    },
  ])('passes history for $label', async ({ currentMessage, history }) => {
    const openAiProvider = {
      chat: vi
        .fn()
        .mockResolvedValue({ reply: 'Response using prior context.' }),
    };
    const conversationsRepository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn().mockResolvedValue({ id: 'conversation_123' }),
      findPendingTaskDeletion: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
      update: vi.fn(),
    };
    const messagesRepository = {
      create: vi.fn().mockResolvedValue({ id: 'new_message' }),
      findByConversation: vi.fn().mockResolvedValue(history),
    };
    const aiToolRegistry = {
      definitions: vi.fn().mockReturnValue([]),
      execute: vi.fn(),
    };
    const module = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: openAiProvider },
        {
          provide: ConversationsRepository,
          useValue: conversationsRepository,
        },
        { provide: MessagesRepository, useValue: messagesRepository },
        { provide: AiToolRegistry, useValue: aiToolRegistry },
        {
          provide: UsersRepository,
          useValue: {
            findAssistantContext: vi
              .fn()
              .mockResolvedValue({ timeZone: 'UTC', aiName: 'Friday' }),
          },
        },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await service.chat('user_123', currentMessage, 'conversation_123');

    expect(conversationsRepository.findById).toHaveBeenCalledWith(
      'user_123',
      'conversation_123',
    );
    expect(messagesRepository.create).toHaveBeenCalledWith(
      'conversation_123',
      'user',
      currentMessage,
    );
    expect(openAiProvider.chat).toHaveBeenCalledWith(
      'user_123',
      history,
      expect.any(Array),
      expect.any(Function),
      'UTC',
      'Friday',
      expect.any(Object),
    );
    expect(
      history.filter(({ content }) => content === currentMessage),
    ).toHaveLength(1);
  });

  it('does not read or send messages from another user conversation', async () => {
    const openAiProvider = { chat: vi.fn() };
    const conversationsRepository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
      update: vi.fn(),
    };
    const messagesRepository = {
      create: vi.fn(),
      findByConversation: vi.fn(),
    };
    const module = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: OpenAiProvider, useValue: openAiProvider },
        {
          provide: ConversationsRepository,
          useValue: conversationsRepository,
        },
        { provide: MessagesRepository, useValue: messagesRepository },
        {
          provide: AiToolRegistry,
          useValue: {
            definitions: vi.fn().mockReturnValue([]),
            execute: vi.fn(),
          },
        },
        {
          provide: UsersRepository,
          useValue: {
            findAssistantContext: vi
              .fn()
              .mockResolvedValue({ timeZone: 'UTC', aiName: 'Friday' }),
          },
        },
      ],
    }).compile();
    const service = module.get<AiService>(AiService);

    await expect(
      service.chat('user_123', 'Use my prior text', 'private_conversation'),
    ).rejects.toThrow(NotFoundException);
    expect(conversationsRepository.findById).toHaveBeenCalledWith(
      'user_123',
      'private_conversation',
    );
    expect(messagesRepository.create).not.toHaveBeenCalled();
    expect(messagesRepository.findByConversation).not.toHaveBeenCalled();
    expect(openAiProvider.chat).not.toHaveBeenCalled();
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
        {
          provide: UsersRepository,
          useValue: {
            findAssistantContext: vi
              .fn()
              .mockResolvedValue({ timeZone: 'UTC', aiName: 'Friday' }),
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
        {
          provide: UsersRepository,
          useValue: {
            findAssistantContext: vi
              .fn()
              .mockResolvedValue({ timeZone: 'UTC', aiName: 'Friday' }),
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
        {
          provide: UsersRepository,
          useValue: {
            findAssistantContext: vi
              .fn()
              .mockResolvedValue({ timeZone: 'UTC', aiName: 'Friday' }),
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
        {
          provide: UsersRepository,
          useValue: {
            findAssistantContext: vi
              .fn()
              .mockResolvedValue({ timeZone: 'UTC', aiName: 'Friday' }),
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
