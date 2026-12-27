import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OpenAiProvider } from './openai.provider.js';
import { ConversationsRepository } from './conversations.repository.js';
import { Prisma } from '../generated/prisma/client.js';
import { MessagesRepository } from './messages.repository.js';
import { AiToolRegistry } from './ai-tool.registry.js';
import { UpdateConversationDto } from './dto/update-conversation.dto.js';
import { UsersRepository } from '../auth/users.repository.js';
import { isExplicitDeletionConfirmation } from './delete-confirmation.js';

const DEFAULT_HISTORY_LIMIT = 12;

@Injectable()
export class AiService {
  private readonly historyLimit: number;

  constructor(
    private readonly openAiProvider: OpenAiProvider,
    private readonly conversationsRepository: ConversationsRepository,
    private readonly messagesRepository: MessagesRepository,
    private readonly aiToolRegistry: AiToolRegistry,
    private readonly usersRepository: UsersRepository,
  ) {
    const configuredLimit = Number(
      process.env.AI_CONVERSATION_HISTORY_LIMIT ?? DEFAULT_HISTORY_LIMIT,
    );
    if (!Number.isSafeInteger(configuredLimit) || configuredLimit < 1) {
      throw new Error(
        'AI_CONVERSATION_HISTORY_LIMIT must be a positive integer',
      );
    }
    this.historyLimit = configuredLimit;
  }

  async chat(
    userId: string,
    message: string,
    conversationId?: string,
    clientMessageId?: string,
  ) {
    let conversation;
    const requestMessages = clientMessageId
      ? await this.messagesRepository.findByClientMessageId(
          userId,
          clientMessageId,
        )
      : [];
    const existingUserMessage = requestMessages.find(
      ({ role }) => role === 'user',
    );
    if (existingUserMessage) {
      if (existingUserMessage.content !== message) {
        throw new BadRequestException(
          'A client message ID cannot be reused for different content',
        );
      }
      if (
        conversationId &&
        existingUserMessage.conversationId !== conversationId
      ) {
        throw new BadRequestException(
          'A client message ID cannot be reused in another conversation',
        );
      }
      conversation = await this.conversationsRepository.findById(
        userId,
        existingUserMessage.conversationId,
      );
      if (!conversation) {
        throw new NotFoundException('Conversation not found');
      }
      const existingAssistantMessage = requestMessages.find(
        ({ role }) => role === 'assistant',
      );
      if (existingAssistantMessage) {
        return {
          conversationId: conversation.id,
          reply: existingAssistantMessage.content,
        };
      }
    } else if (conversationId) {
      conversation = await this.conversationsRepository.findById(
        userId,
        conversationId,
      );
      if (!conversation) {
        throw new NotFoundException('Conversation not found');
      }
    } else {
      const title =
        message.length <= 50 ? message : `${message.slice(0, 47).trim()}...`;
      conversation = await this.conversationsRepository.create(userId, title);
    }

    if (!existingUserMessage) {
      if (clientMessageId) {
        await this.messagesRepository.create(
          conversation.id,
          'user',
          message,
          clientMessageId,
        );
      } else {
        await this.messagesRepository.create(conversation.id, 'user', message);
      }
    }
    const history = await this.messagesRepository.findByConversation(
      conversation.id,
      this.historyLimit,
    );
    if (!isExplicitDeletionConfirmation(message)) {
      await this.conversationsRepository.clearPendingTaskDeletion?.(
        userId,
        conversation.id,
      );
    }
    const assistantContext =
      await this.usersRepository.findAssistantContext(userId);
    if (!assistantContext) throw new NotFoundException('User not found');
    const response = await this.openAiProvider.chat(
      userId,
      history.map(({ role, content }) => ({ role, content })),
      this.aiToolRegistry.definitions(),
      (name, argumentsJson) =>
        this.aiToolRegistry.execute(name, argumentsJson, userId, {
          conversationId: conversation.id,
          userMessage: message,
          ...(clientMessageId ? { clientMessageId } : {}),
        }),
      assistantContext.timeZone,
      assistantContext.aiName,
      {
        personality: assistantContext.assistantPersonality,
        responseStyle: assistantContext.assistantResponseStyle,
        language: assistantContext.assistantLanguage,
        timeFormat: assistantContext.timeFormat,
        dateFormat: assistantContext.dateFormat,
      },
    );
    if (clientMessageId) {
      await this.messagesRepository.create(
        conversation.id,
        'assistant',
        response.reply,
        clientMessageId,
      );
    } else {
      await this.messagesRepository.create(
        conversation.id,
        'assistant',
        response.reply,
      );
    }
    return { conversationId: conversation.id, reply: response.reply };
  }

  createConversation(userId: string, title?: string) {
    return this.conversationsRepository.create(
      userId,
      title?.trim() || 'New conversation',
    );
  }

  findConversations(userId: string) {
    return this.conversationsRepository.findAll(userId);
  }

  async findConversation(userId: string, id: string) {
    const conversation = await this.conversationsRepository.findById(
      userId,
      id,
    );
    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }
    return conversation;
  }

  async deleteConversation(userId: string, id: string): Promise<void> {
    try {
      await this.conversationsRepository.delete(userId, id);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Conversation not found');
      }
      throw error;
    }
  }

  async updateConversation(
    userId: string,
    id: string,
    data: UpdateConversationDto,
  ) {
    if (data.title === undefined && data.isPinned === undefined) {
      throw new BadRequestException('Provide a title or pin state');
    }

    const update: { title?: string; isPinned?: boolean } = {};
    if (data.title !== undefined) update.title = data.title.trim();
    if (data.isPinned !== undefined) update.isPinned = data.isPinned;

    try {
      return await this.conversationsRepository.update(userId, id, update);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Conversation not found');
      }
      throw error;
    }
  }
}
