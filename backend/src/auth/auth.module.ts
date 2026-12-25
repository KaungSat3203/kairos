import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { UsersRepository } from './users.repository.js';
import { JwtService } from './jwt.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { RefreshSessionsRepository } from './refresh-sessions.repository.js';
import { GoogleOAuthService } from './google-oauth.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    UsersRepository,
    PasswordService,
    JwtService,
    JwtAuthGuard,
    RefreshSessionsRepository,
    GoogleOAuthService,
  ],
  exports: [PasswordService, JwtService, JwtAuthGuard, UsersRepository],
})
export class AuthModule {}
