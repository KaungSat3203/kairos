import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AccessTokenPayload } from '../auth/jwt.service.js';
import { AiService } from './ai.service.js';
import { ChatDto } from './dto/chat.dto.js';
import { CreateConversationDto } from './dto/create-conversation.dto.js';
import { UpdateConversationDto } from './dto/update-conversation.dto.js';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('chat')
  chat(@Body() data: ChatDto, @CurrentUser() user: AccessTokenPayload) {
    return this.aiService.chat(
      user.sub,
      data.message,
      data.conversationId,
      data.clientMessageId,
    );
  }

  @Post('conversations')
  createConversation(
    @Body() data: CreateConversationDto,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.aiService.createConversation(user.sub, data.title);
  }

  @Get('conversations')
  findConversations(@CurrentUser() user: AccessTokenPayload) {
    return this.aiService.findConversations(user.sub);
  }

  @Get('conversations/:id')
  findConversation(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.aiService.findConversation(user.sub, id);
  }

  @Patch('conversations/:id')
  updateConversation(
    @Param('id') id: string,
    @Body() data: UpdateConversationDto,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.aiService.updateConversation(user.sub, id, data);
  }

  @Delete('conversations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteConversation(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.aiService.deleteConversation(user.sub, id);
  }
}
