import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EventsModule } from '../events/events.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { PlannedController } from './planned.controller.js';
import { PlannedService } from './planned.service.js';

@Module({
  imports: [AuthModule, EventsModule, TasksModule],
  controllers: [PlannedController],
  providers: [PlannedService],
  exports: [PlannedService],
})
export class PlannedModule {}
