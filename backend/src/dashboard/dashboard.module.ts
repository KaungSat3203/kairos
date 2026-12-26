import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlannedModule } from '../planned/planned.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [AuthModule, PlannedModule, TasksModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
