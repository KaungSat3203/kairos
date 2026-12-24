import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { UsersRepository } from './users.repository.js';
import { JwtService } from './jwt.service.js';
import { RefreshSessionsRepository } from './refresh-sessions.repository.js';
import { createHash } from 'node:crypto';

describe('AuthService', () => {
  let service: AuthService;
  let usersRepository: {
    create: ReturnType<typeof vi.fn>;
    findByEmail: ReturnType<typeof vi.fn>;
    configureTimeZoneIfUnset: ReturnType<typeof vi.fn>;
    updateProfile: ReturnType<typeof vi.fn>;
  };
  let passwordService: {
    hash: ReturnType<typeof vi.fn>;
    verify: ReturnType<typeof vi.fn>;
  };
  let jwtService: {
    sign: ReturnType<typeof vi.fn>;
  };
  let refreshSessionsRepository: {
    create: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    rotate: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    usersRepository = {
      create: vi.fn(),
      findByEmail: vi.fn(),
      configureTimeZoneIfUnset: vi.fn(),
      updateProfile: vi.fn(),
    };
    passwordService = {
      hash: vi.fn().mockResolvedValue('scrypt:hash'),
      verify: vi.fn(),
    };
    jwtService = {
      sign: vi.fn().mockResolvedValue('signed-access-token'),
    };
    refreshSessionsRepository = {
      create: vi.fn().mockResolvedValue(undefined),
      findById: vi.fn(),
      rotate: vi.fn(),
      revoke: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersRepository, useValue: usersRepository },
        { provide: PasswordService, useValue: passwordService },
        { provide: JwtService, useValue: jwtService },
        {
          provide: RefreshSessionsRepository,
          useValue: refreshSessionsRepository,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('normalizes registration values and stores only a password hash', async () => {
    const user = {
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    usersRepository.create.mockResolvedValue(user);

    await expect(
      service.register({
        email: '  Kai@Example.com ',
        password: 'a-strong-password',
        name: '  Kai  ',
      }),
    ).resolves.toBe(user);

    expect(passwordService.hash).toHaveBeenCalledWith('a-strong-password');
    expect(usersRepository.create).toHaveBeenCalledWith({
      email: 'kai@example.com',
      passwordHash: 'scrypt:hash',
      name: 'Kai',
    });
  });

  it('maps duplicate emails to ConflictException', async () => {
    usersRepository.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.register({
        email: 'kai@example.com',
        password: 'a-strong-password',
        name: 'Kai',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('stores a detected valid time zone when registering', async () => {
    usersRepository.create.mockResolvedValue({
      id: 'user_123',
      timeZone: 'Asia/Yangon',
      timeZoneConfigured: true,
    });

    await service.register({
      email: 'kai@example.com',
      password: 'a-strong-password',
      name: 'Kai',
      timeZone: 'Asia/Yangon',
    });

    expect(usersRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        timeZone: 'Asia/Yangon',
        timeZoneConfigured: true,
      }),
    );
  });

  it('rejects invalid time zones during registration', async () => {
    await expect(
      service.register({
        email: 'kai@example.com',
        password: 'a-strong-password',
        name: 'Kai',
        timeZone: 'Not/A_Timezone',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(usersRepository.create).not.toHaveBeenCalled();
  });

  it('logs in a user with matching credentials', async () => {
    usersRepository.findByEmail.mockResolvedValue({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      aiName: 'Kairos',
      timeZone: 'UTC',
      timeZoneConfigured: true,
      passwordHash: 'scrypt:stored',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    passwordService.verify.mockResolvedValue(true);

    await expect(
      service.login({
        email: '  Kai@Example.com ',
        password: 'a-strong-password',
      }),
    ).resolves.toMatchObject({
      accessToken: 'signed-access-token',
      refreshToken: expect.stringMatching(
        /^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/i,
      ),
      user: {
        id: 'user_123',
        email: 'kai@example.com',
        name: 'Kai',
        aiName: 'Kairos',
      },
    });
    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 'user_123',
      email: 'kai@example.com',
    });
    expect(refreshSessionsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_123',
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        expiresAt: expect.any(Date),
      }),
    );
    expect(usersRepository.findByEmail).toHaveBeenCalledWith('kai@example.com');
  });

  it('sets the device zone on login', async () => {
    usersRepository.findByEmail.mockResolvedValue({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      aiName: 'Kairos',
      timeZone: 'UTC',
      timeZoneConfigured: false,
      passwordHash: 'scrypt:stored',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    usersRepository.configureTimeZoneIfUnset.mockResolvedValue({ count: 1 });
    passwordService.verify.mockResolvedValue(true);

    const result = await service.login({
      email: 'kai@example.com',
      password: 'a-strong-password',
      timeZone: 'Asia/Bangkok',
    });

    expect(usersRepository.configureTimeZoneIfUnset).toHaveBeenCalledWith(
      'user_123',
      'Asia/Bangkok',
    );
    expect(result.user).toMatchObject({
      timeZone: 'Asia/Bangkok',
      timeZoneConfigured: true,
    });
  });

  it('preserves a manually selected timezone at login', async () => {
    usersRepository.findByEmail.mockResolvedValue({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      aiName: 'Kairos',
      timeZone: 'America/New_York',
      timeZoneConfigured: true,
      passwordHash: 'scrypt:stored',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    passwordService.verify.mockResolvedValue(true);

    const result = await service.login({
      email: 'kai@example.com',
      password: 'a-strong-password',
      timeZone: 'Asia/Yangon',
    });

    expect(usersRepository.configureTimeZoneIfUnset).not.toHaveBeenCalled();
    expect(result.user).toMatchObject({
      timeZone: 'America/New_York',
      timeZoneConfigured: true,
    });
  });

  it('keeps UTC when login cannot provide a valid browser timezone', async () => {
    usersRepository.findByEmail.mockResolvedValue({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      aiName: 'Kairos',
      timeZone: 'UTC',
      timeZoneConfigured: false,
      passwordHash: 'scrypt:stored',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    passwordService.verify.mockResolvedValue(true);

    const result = await service.login({
      email: 'kai@example.com',
      password: 'a-strong-password',
    });

    expect(usersRepository.configureTimeZoneIfUnset).not.toHaveBeenCalled();
    expect(result.user).toMatchObject({
      timeZone: 'UTC',
      timeZoneConfigured: false,
    });
  });

  it('rotates a valid refresh token and issues a new access token', async () => {
    const sessionId = 'c03b86b1-c299-4c50-93f6-9d79c872c8b1';
    const secret = 'a'.repeat(43);
    const tokenHash = createHash('sha256').update(secret).digest('hex');
    refreshSessionsRepository.findById.mockResolvedValue({
      id: sessionId,
      tokenHash,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'user_123', email: 'kai@example.com' },
    });
    refreshSessionsRepository.rotate.mockResolvedValue({ count: 1 });

    const result = await service.refresh(`${sessionId}.${secret}`);

    expect(result.accessToken).toBe('signed-access-token');
    expect(result.refreshToken).toMatch(
      new RegExp(`^${sessionId}\\.[A-Za-z0-9_-]{43}$`),
    );
    expect(result.refreshToken).not.toBe(`${sessionId}.${secret}`);
    expect(refreshSessionsRepository.rotate).toHaveBeenCalledWith(
      sessionId,
      tokenHash,
      expect.stringMatching(/^[a-f0-9]{64}$/),
      expect.any(Date),
    );
    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 'user_123',
      email: 'kai@example.com',
    });
  });

  it('rejects reused refresh tokens and does not issue access tokens', async () => {
    const sessionId = 'c03b86b1-c299-4c50-93f6-9d79c872c8b1';
    const secret = 'a'.repeat(43);
    refreshSessionsRepository.findById.mockResolvedValue({
      id: sessionId,
      tokenHash: createHash('sha256').update(secret).digest('hex'),
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'user_123', email: 'kai@example.com' },
    });
    refreshSessionsRepository.rotate.mockResolvedValue({ count: 0 });

    await expect(service.refresh(`${sessionId}.${secret}`)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(jwtService.sign).not.toHaveBeenCalled();
  });

  it('revokes the matching refresh session on logout', async () => {
    const sessionId = 'c03b86b1-c299-4c50-93f6-9d79c872c8b1';
    const secret = 'a'.repeat(43);

    await service.logout(`${sessionId}.${secret}`);

    expect(refreshSessionsRepository.revoke).toHaveBeenCalledWith(
      sessionId,
      createHash('sha256').update(secret).digest('hex'),
    );
  });

  it('uses a generic unauthorized response for unknown users or wrong passwords', async () => {
    usersRepository.findByEmail.mockResolvedValue(null);
    await expect(
      service.login({
        email: 'missing@example.com',
        password: 'a-strong-password',
      }),
    ).rejects.toThrow(UnauthorizedException);

    usersRepository.findByEmail.mockResolvedValue({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      passwordHash: 'scrypt:stored',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    passwordService.verify.mockResolvedValue(false);
    await expect(
      service.login({
        email: 'kai@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('updates and returns the authenticated user profile', async () => {
    const updatedUser = {
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kairos User',
      aiName: 'Friday',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    usersRepository.updateProfile.mockResolvedValue(updatedUser);

    await expect(
      service.updateProfile('user_123', {
        name: '  Kairos User  ',
        timeZone: 'Asia/Yangon',
        aiName: '  Friday  ',
        assistantPersonality: 'calm',
        assistantResponseStyle: 'concise',
        assistantLanguage: 'Burmese',
        timeFormat: 'twenty_four_hour',
        dateFormat: 'year_month_day',
        weekStartsOn: 'monday',
      }),
    ).resolves.toBe(updatedUser);
    expect(usersRepository.updateProfile).toHaveBeenCalledWith('user_123', {
      name: 'Kairos User',
      timeZone: 'Asia/Yangon',
      timeZoneConfigured: true,
      aiName: 'Friday',
      assistantPersonality: 'calm',
      assistantResponseStyle: 'concise',
      assistantLanguage: 'Burmese',
      timeFormat: 'twenty_four_hour',
      dateFormat: 'year_month_day',
      weekStartsOn: 'monday',
    });
  });

  it.each(['X', ' '.repeat(3), 'A'.repeat(31)])(
    'rejects invalid AI assistant names: %j',
    async (aiName) => {
      await expect(
        service.updateProfile('user_123', { aiName }),
      ).rejects.toThrow(BadRequestException);
      expect(usersRepository.updateProfile).not.toHaveBeenCalled();
    },
  );

  it('returns not found when the authenticated user no longer exists', async () => {
    usersRepository.updateProfile.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.updateProfile('missing_user', { name: 'Kai' }),
    ).rejects.toThrow('User not found');
  });

  it('rejects invalid configured time zones', async () => {
    await expect(
      service.updateProfile('user_123', { timeZone: 'Not/A_Timezone' }),
    ).rejects.toThrow(BadRequestException);
    expect(usersRepository.updateProfile).not.toHaveBeenCalled();
  });
});
