import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Patch,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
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
import { isAllowedFrontendOrigin } from '../frontend-origins.js';
import {
  GoogleOAuthFlowError,
  GoogleOAuthService,
} from './google-oauth.service.js';

const REFRESH_COOKIE_NAME = 'kairos_refresh';
const GOOGLE_STATE_COOKIE_NAME = 'kairos_google_state';

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly googleOAuthService: GoogleOAuthService,
  ) {}

  @Get('google')
  google(
    @Query('returnTo') returnTo: string | undefined,
    @Res() response: Response,
  ) {
    try {
      const { authorizationUrl, stateCookie } =
        this.googleOAuthService.begin(returnTo);
      response.cookie(
        GOOGLE_STATE_COOKIE_NAME,
        stateCookie,
        this.googleStateCookieOptions(),
      );
      return response.redirect(authorizationUrl);
    } catch (error) {
      const reason =
        error instanceof ServiceUnavailableException ? 'unavailable' : 'failed';
      return response.redirect(
        this.googleOAuthService.failureRedirectUrl(
          this.googleOAuthService.safeReturnOrigin(returnTo),
          reason,
        ),
      );
    }
  }

  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') providerError: string | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const stateCookie = this.readCookie(request, GOOGLE_STATE_COOKIE_NAME);
    const fallbackOrigin =
      this.googleOAuthService.returnOriginFromCookie(stateCookie);
    response.clearCookie(
      GOOGLE_STATE_COOKIE_NAME,
      this.googleStateCookieOptions(),
    );

    try {
      const { identity, returnOrigin } =
        await this.googleOAuthService.complete(
          code,
          state,
          stateCookie,
          providerError,
        );
      const session = await this.authService.loginWithGoogle(identity);
      this.setRefreshCookie(
        response,
        session.refreshToken,
        session.refreshTokenExpiresAt,
      );
      return response.redirect(
        this.googleOAuthService.successRedirectUrl(returnOrigin),
      );
    } catch (error) {
      const reason =
        error instanceof GoogleOAuthFlowError
          ? error.reason
          : error instanceof ConflictException
            ? 'account'
            : 'failed';
      if (reason !== 'cancelled') {
        this.logger.warn(`Google sign-in failed (${reason})`);
      }
      return response.redirect(
        this.googleOAuthService.failureRedirectUrl(
          error instanceof GoogleOAuthFlowError
            ? error.returnOrigin
            : fallbackOrigin,
          reason,
        ),
      );
    }
  }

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

  @Get('me')
  @UseGuards(JwtAuthGuard)
  currentUser(@CurrentUser() user: AccessTokenPayload) {
    return this.authService.findCurrentUser(user.sub);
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
    const configuredSameSite =
      process.env.AUTH_COOKIE_SAME_SITE ??
      (process.env.NODE_ENV === 'production' ? 'none' : 'lax');
    switch (configuredSameSite) {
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

  private readCookie(request: Request, name: string) {
    return request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`))
      ?.slice(name.length + 1);
  }

  private googleStateCookieOptions() {
    return {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/auth/google',
      maxAge: 5 * 60 * 1000,
    };
  }

  private assertAllowedOrigin(request: Request) {
    const origin = request.headers.origin;
    if (!origin) return;

    if (!isAllowedFrontendOrigin(origin)) {
      throw new ForbiddenException('Origin not allowed');
    }
  }
}
