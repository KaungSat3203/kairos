import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import { OpenAiProvider } from './openai.provider.js';
import { ConversationsRepository } from './conversations.repository.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { MessagesRepository } from './messages.repository.js';
import { AiToolRegistry } from './ai-tool.registry.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { EventsModule } from '../events/events.module.js';

@Module({
  imports: [AuthModule, PrismaModule, TasksModule, EventsModule],
  controllers: [AiController],
  providers: [
    AiService,
    OpenAiProvider,
    ConversationsRepository,
    MessagesRepository,
    AiToolRegistry,
  ],
})
export class AiModule {}
