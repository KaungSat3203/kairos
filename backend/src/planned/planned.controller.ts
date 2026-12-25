import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AccessTokenPayload } from '../auth/jwt.service.js';
import { PlannedQueryDto } from './dto/planned-query.dto.js';
import { PlannedService } from './planned.service.js';

@Controller('planned')
@UseGuards(JwtAuthGuard)
export class PlannedController {
  constructor(private readonly plannedService: PlannedService) {}

  @Get()
  findAll(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: PlannedQueryDto,
  ) {
    return this.plannedService.findAll(user.sub, query.historyPage);
  }
}
