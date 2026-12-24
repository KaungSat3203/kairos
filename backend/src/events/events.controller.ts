import {
  Body,
  ConflictException,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AccessTokenPayload } from '../auth/jwt.service.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { ListEventsQueryDto } from './dto/list-events-query.dto.js';
import { ScheduleQueryDto } from './dto/schedule-query.dto.js';
import { UpdateEventDto } from './dto/update-event.dto.js';
import { EventsService } from './events.service.js';

@Controller('events')
@UseGuards(JwtAuthGuard)
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  async create(
    @Body() data: CreateEventDto,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.throwOnConflict(
      await this.eventsService.create(user.sub, data),
    );
  }

  @Get()
  findAll(
    @Query() query: ListEventsQueryDto,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.eventsService.findAll(user.sub, query);
  }

  @Get('schedule')
  getSchedule(
    @Query() query: ScheduleQueryDto,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.eventsService.getSchedule(user.sub, query);
  }

  @Get(':id')
  findById(@Param('id') id: string, @CurrentUser() user: AccessTokenPayload) {
    return this.eventsService.findById(user.sub, id);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() data: UpdateEventDto,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.throwOnConflict(
      await this.eventsService.update(user.sub, id, data),
    );
  }

  @Patch(':id/cancel')
  cancel(@Param('id') id: string, @CurrentUser() user: AccessTokenPayload) {
    return this.eventsService.cancel(user.sub, id);
  }

  private throwOnConflict<T extends { success: boolean }>(result: T): T {
    if (!result.success) throw new ConflictException(result);
    return result;
  }
}
