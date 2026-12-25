import { ForbiddenException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import {
  GoogleOAuthFlowError,
  GoogleOAuthService,
} from './google-oauth.service.js';

describe('AuthController', () => {
  const originalFrontendUrl = process.env.FRONTEND_URL;
  const originalSameSite = process.env.AUTH_COOKIE_SAME_SITE;
  const originalNodeEnv = process.env.NODE_ENV;
  let authService: {
    login: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
    register: ReturnType<typeof vi.fn>;
    updateProfile: ReturnType<typeof vi.fn>;
    loginWithGoogle: ReturnType<typeof vi.fn>;
    findCurrentUser: ReturnType<typeof vi.fn>;
  };
  let googleOAuthService: {
    begin: ReturnType<typeof vi.fn>;
    safeReturnOrigin: ReturnType<typeof vi.fn>;
    failureRedirectUrl: ReturnType<typeof vi.fn>;
    returnOriginFromCookie: ReturnType<typeof vi.fn>;
    complete: ReturnType<typeof vi.fn>;
    successRedirectUrl: ReturnType<typeof vi.fn>;
  };
  let controller: AuthController;

  beforeEach(() => {
    process.env.FRONTEND_URL = 'http://localhost:3001';
    process.env.AUTH_COOKIE_SAME_SITE = 'lax';
    authService = {
      login: vi.fn(),
      refresh: vi.fn(),
      logout: vi.fn(),
      register: vi.fn(),
      updateProfile: vi.fn(),
      loginWithGoogle: vi.fn(),
      findCurrentUser: vi.fn(),
    };
    googleOAuthService = {
      begin: vi.fn(),
      safeReturnOrigin: vi.fn().mockReturnValue('http://localhost:3001'),
      failureRedirectUrl: vi
        .fn()
        .mockReturnValue('http://localhost:3001/login?google=error'),
      returnOriginFromCookie: vi.fn().mockReturnValue('http://localhost:3001'),
      complete: vi.fn(),
      successRedirectUrl: vi
        .fn()
        .mockReturnValue('http://localhost:3001/login?google=success'),
    };
    controller = new AuthController(
      authService as unknown as AuthService,
      googleOAuthService as unknown as GoogleOAuthService,
    );
  });

  afterAll(() => {
    if (originalFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = originalFrontendUrl;
    if (originalSameSite === undefined) {
      delete process.env.AUTH_COOKIE_SAME_SITE;
    } else {
      process.env.AUTH_COOKIE_SAME_SITE = originalSameSite;
    }
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  });

  it('sets the refresh token as an HttpOnly cookie and omits it from JSON', async () => {
    const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    authService.login.mockResolvedValue({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      refreshTokenExpiresAt: expiresAt,
      user: { id: 'user_123', email: 'kai@example.com', name: 'Kai' },
    });
    const response = { cookie: vi.fn() };

    await expect(
      controller.login(
        { email: 'kai@example.com', password: 'pass' },
        response as unknown as Response,
      ),
    ).resolves.toEqual({
      accessToken: 'access-token',
      user: { id: 'user_123', email: 'kai@example.com', name: 'Kai' },
    });
    expect(response.cookie).toHaveBeenCalledWith(
      'kairos_refresh',
      'refresh-token',
      expect.objectContaining({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/auth',
        expires: expiresAt,
      }),
    );
  });

  it('starts Google authorization with a short-lived HttpOnly state cookie', () => {
    googleOAuthService.begin.mockReturnValue({
      authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?...',
      stateCookie: 'opaque-state',
    });
    const response = { cookie: vi.fn(), redirect: vi.fn() };

    controller.google(
      'http://localhost:3001',
      response as unknown as Response,
    );

    expect(googleOAuthService.begin).toHaveBeenCalledWith(
      'http://localhost:3001',
    );
    expect(response.cookie).toHaveBeenCalledWith(
      'kairos_google_state',
      'opaque-state',
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        path: '/auth/google',
        maxAge: 300_000,
      }),
    );
    expect(response.redirect).toHaveBeenCalledWith(
      'https://accounts.google.com/o/oauth2/v2/auth?...',
    );
  });

  it('sets the existing refresh cookie and redirects after a valid callback', async () => {
    const identity = {
      subject: 'google-subject',
      email: 'kai@example.com',
      emailVerified: true,
      name: 'Kai',
    };
    googleOAuthService.complete.mockResolvedValue({
      identity,
      returnOrigin: 'http://localhost:3001',
    });
    authService.loginWithGoogle.mockResolvedValue({
      refreshToken: 'refresh-token',
      refreshTokenExpiresAt: new Date(Date.now() + 60_000),
      user: { id: 'user_123' },
    });
    const response = {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
      redirect: vi.fn(),
    };

    await controller.googleCallback(
      'authorization-code',
      'state-value',
      undefined,
      {
        headers: { cookie: 'kairos_google_state=state-cookie' },
      } as Request,
      response as unknown as Response,
    );

    expect(authService.loginWithGoogle).toHaveBeenCalledWith(identity);
    expect(response.cookie).toHaveBeenCalledWith(
      'kairos_refresh',
      'refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/auth' }),
    );
    expect(response.redirect).toHaveBeenCalledWith(
      'http://localhost:3001/login?google=success',
    );
  });

  it('redirects cancelled Google consent without creating an account session', async () => {
    googleOAuthService.complete.mockRejectedValue(
      new GoogleOAuthFlowError('cancelled', 'http://localhost:3001'),
    );
    const response = {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
      redirect: vi.fn(),
    };

    await controller.googleCallback(
      undefined,
      'state-value',
      'access_denied',
      { headers: { cookie: 'kairos_google_state=state-cookie' } } as Request,
      response as unknown as Response,
    );

    expect(authService.loginWithGoogle).not.toHaveBeenCalled();
    expect(googleOAuthService.failureRedirectUrl).toHaveBeenCalledWith(
      'http://localhost:3001',
      'cancelled',
    );
    expect(response.cookie).not.toHaveBeenCalled();
  });

  it('uses a secure cross-site refresh cookie by default in production', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.AUTH_COOKIE_SAME_SITE;
    authService.login.mockResolvedValue({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      refreshTokenExpiresAt: new Date(Date.now() + 60_000),
      user: { id: 'user_123', email: 'kai@example.com', name: 'Kai' },
    });
    const response = { cookie: vi.fn() };

    await controller.login(
      { email: 'kai@example.com', password: 'pass' },
      response as unknown as Response,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'kairos_refresh',
      'refresh-token',
      expect.objectContaining({ secure: true, sameSite: 'none' }),
    );
  });

  it('updates assistant settings for the authenticated user only', async () => {
    const updatedUser = {
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      aiName: 'Friday',
      timeZone: 'UTC',
    };
    authService.updateProfile.mockResolvedValue(updatedUser);

    await expect(
      controller.updateProfile(
        { aiName: 'Friday' },
        { sub: 'user_123', email: 'kai@example.com' },
      ),
    ).resolves.toBe(updatedUser);
    expect(authService.updateProfile).toHaveBeenCalledWith('user_123', {
      aiName: 'Friday',
    });
  });

  it('rotates the cookie during refresh and rejects untrusted origins', async () => {
    authService.refresh.mockResolvedValue({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      refreshTokenExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    });
    const response = { cookie: vi.fn(), clearCookie: vi.fn() };
    const request = {
      headers: {
        origin: 'http://localhost:3001',
        cookie: 'other=value; kairos_refresh=old-refresh-token',
      },
    };

    await expect(
      controller.refresh(request as Request, response as unknown as Response),
    ).resolves.toEqual({ accessToken: 'new-access-token' });
    expect(authService.refresh).toHaveBeenCalledWith('old-refresh-token');
    expect(response.cookie).toHaveBeenCalledWith(
      'kairos_refresh',
      'new-refresh-token',
      expect.any(Object),
    );

    await expect(
      controller.refresh(
        {
          headers: {
            origin: 'https://untrusted.example',
            cookie: 'kairos_refresh=old-refresh-token',
          },
        } as Request,
        response as unknown as Response,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('revokes the refresh session and clears its cookie at logout', async () => {
    const response = { clearCookie: vi.fn() };

    await controller.logout(
      {
        headers: {
          origin: 'http://localhost:3001',
          cookie: 'kairos_refresh=refresh-token',
        },
      } as Request,
      response as unknown as Response,
    );

    expect(authService.logout).toHaveBeenCalledWith('refresh-token');
    expect(response.clearCookie).toHaveBeenCalledWith(
      'kairos_refresh',
      expect.objectContaining({ httpOnly: true, path: '/auth' }),
    );
  });
});
