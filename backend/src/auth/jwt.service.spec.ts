import { JwtService } from './jwt.service.js';

describe('JwtService', () => {
  it('signs and verifies an access token payload', async () => {
    process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-32-characters';
    const jwtService = new JwtService();
    const token = await jwtService.sign({
      sub: 'user_123',
      email: 'kai@example.com',
    });

    await expect(jwtService.verify(token)).resolves.toEqual({
      sub: 'user_123',
      email: 'kai@example.com',
    });
  });

  it('rejects an invalid or expired access token', async () => {
    process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-32-characters';
    process.env.JWT_EXPIRES_IN_SECONDS = '60';
    const jwtService = new JwtService();

    await expect(jwtService.verify('not-a-valid-token')).rejects.toBeDefined();
  });
});
