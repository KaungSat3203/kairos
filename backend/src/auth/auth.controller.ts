import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { CurrentUser } from './current-user.decorator.js';
import type { AccessTokenPayload } from './jwt.service.js';

const REFRESH_COOKIE_NAME = 'kairos_refresh';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(@Body() data: RegisterDto) {
    return this.authService.register(data);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() data: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(data);
    this.setRefreshCookie(
      response,
      result.refreshToken,
      result.refreshTokenExpiresAt,
    );
    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertAllowedOrigin(request);
    try {
      const result = await this.authService.refresh(
        this.readRefreshCookie(request) ?? '',
      );
      this.setRefreshCookie(
        response,
        result.refreshToken,
        result.refreshTokenExpiresAt,
      );
      return { accessToken: result.accessToken };
    } catch (error) {
      response.clearCookie(REFRESH_COOKIE_NAME, this.refreshCookieOptions());
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertAllowedOrigin(request);
    await this.authService.logout(this.readRefreshCookie(request));
    response.clearCookie(REFRESH_COOKIE_NAME, this.refreshCookieOptions());
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  updateProfile(
    @Body() data: UpdateProfileDto,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.authService.updateProfile(user.sub, data);
  }

  private setRefreshCookie(response: Response, token: string, expiresAt: Date) {
    response.cookie(REFRESH_COOKIE_NAME, token, {
      ...this.refreshCookieOptions(),
      expires: expiresAt,
    });
  }

  private refreshCookieOptions() {
    let sameSite: 'lax' | 'strict' | 'none';
    switch (process.env.AUTH_COOKIE_SAME_SITE ?? 'lax') {
      case 'lax':
        sameSite = 'lax';
        break;
      case 'strict':
        sameSite = 'strict';
        break;
      case 'none':
        sameSite = 'none';
        break;
      default:
        throw new Error('AUTH_COOKIE_SAME_SITE must be lax, strict, or none');
    }

    return {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production' || sameSite === 'none',
      sameSite,
      path: '/auth',
    };
  }

  private readRefreshCookie(request: Request) {
    const cookie = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${REFRESH_COOKIE_NAME}=`));
    return cookie?.slice(REFRESH_COOKIE_NAME.length + 1);
  }

  private assertAllowedOrigin(request: Request) {
    const origin = request.headers.origin;
    if (!origin) return;

    const allowedOrigin = process.env.FRONTEND_URL ?? 'http://localhost:3001';
    let isAllowedOrigin = false;
    try {
      isAllowedOrigin =
        new URL(origin).origin === new URL(allowedOrigin).origin;
    } catch {
      isAllowedOrigin = false;
    }
    if (!isAllowedOrigin) {
      throw new ForbiddenException('Origin not allowed');
    }
  }
}
