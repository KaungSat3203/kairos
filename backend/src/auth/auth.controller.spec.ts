import { ForbiddenException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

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
    };
    controller = new AuthController(authService as unknown as AuthService);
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
