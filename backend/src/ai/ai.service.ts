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

const DEFAULT_HISTORY_LIMIT = 12;

@Injectable()
export class AiService {
  private readonly historyLimit: number;

  constructor(
    private readonly openAiProvider: OpenAiProvider,
    private readonly conversationsRepository: ConversationsRepository,
    private readonly messagesRepository: MessagesRepository,
    private readonly aiToolRegistry: AiToolRegistry,
  ) {
    const configuredLimit = Number(
      process.env.AI_CONVERSATION_HISTORY_LIMIT ?? DEFAULT_HISTORY_LIMIT,
    );
    if (!Number.isSafeInteger(configuredLimit) || configuredLimit < 1) {
      throw new Error('AI_CONVERSATION_HISTORY_LIMIT must be a positive integer');
    }
    this.historyLimit = configuredLimit;
  }

  async chat(userId: string, message: string, conversationId?: string) {
    let conversation;
    if (conversationId) {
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

    await this.messagesRepository.create(conversation.id, 'user', message);
    const history = await this.messagesRepository.findByConversation(
      conversation.id,
      this.historyLimit,
    );
    const response = await this.openAiProvider.chat(
      userId,
      history.map(({ role, content }) => ({ role, content })),
      this.aiToolRegistry.definitions(),
      (name, argumentsJson) =>
        this.aiToolRegistry.execute(name, argumentsJson, userId),
    );
    await this.messagesRepository.create(
      conversation.id,
      'assistant',
      response.reply,
    );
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
