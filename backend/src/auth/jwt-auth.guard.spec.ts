import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('JwtAuthGuard', () => {
  function createContext(
    authorization?: string,
  ): ExecutionContext & {
    request: { headers: Record<string, string>; user?: unknown };
  } {
    const request: { headers: Record<string, string>; user?: unknown } = {
      headers: {},
    };
    if (authorization) {
      request.headers.authorization = authorization;
    }

    return {
      request,
      switchToHttp: () =>
        ({
          getRequest: () => request,
        }) as never,
      getClass: vi.fn(),
      getHandler: vi.fn(),
      getType: vi.fn(),
      getArgs: vi.fn(),
      getArgByIndex: vi.fn(),
      switchToRpc: vi.fn(),
      switchToWs: vi.fn(),
    } as unknown as ExecutionContext & {
      request: { headers: Record<string, string>; user?: unknown };
    };
  }

  it('attaches a verified bearer token payload to the request', async () => {
    const jwtService = {
      verify: vi.fn().mockResolvedValue({
        sub: 'user_123',
        email: 'kai@example.com',
      }),
    };
    const guard = new JwtAuthGuard(jwtService as never);
    const context = createContext('Bearer valid-token');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(context.request.user).toEqual({
      sub: 'user_123',
      email: 'kai@example.com',
    });
  });

  it('rejects missing, malformed, and invalid bearer tokens', async () => {
    const jwtService = {
      verify: vi.fn().mockRejectedValue(new Error('Invalid token')),
    };
    const guard = new JwtAuthGuard(jwtService as never);

    await expect(guard.canActivate(createContext())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      guard.canActivate(createContext('Basic credentials')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      guard.canActivate(createContext('Bearer invalid-token')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
