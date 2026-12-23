import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { UsersRepository } from './users.repository.js';
import { JwtService } from './jwt.service.js';

describe('AuthService', () => {
  let service: AuthService;
  let usersRepository: {
    create: ReturnType<typeof vi.fn>;
    findByEmail: ReturnType<typeof vi.fn>;
    updateName: ReturnType<typeof vi.fn>;
  };
  let passwordService: {
    hash: ReturnType<typeof vi.fn>;
    verify: ReturnType<typeof vi.fn>;
  };
  let jwtService: {
    sign: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    usersRepository = {
      create: vi.fn(),
      findByEmail: vi.fn(),
      updateName: vi.fn(),
    };
    passwordService = {
      hash: vi.fn().mockResolvedValue('scrypt:hash'),
      verify: vi.fn(),
    };
    jwtService = {
      sign: vi.fn().mockResolvedValue('signed-access-token'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersRepository, useValue: usersRepository },
        { provide: PasswordService, useValue: passwordService },
        { provide: JwtService, useValue: jwtService },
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

  it('logs in a user with matching credentials', async () => {
    usersRepository.findByEmail.mockResolvedValue({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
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
      user: {
        id: 'user_123',
        email: 'kai@example.com',
        name: 'Kai',
      },
    });
    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 'user_123',
      email: 'kai@example.com',
    });
    expect(usersRepository.findByEmail).toHaveBeenCalledWith('kai@example.com');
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
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    usersRepository.updateName.mockResolvedValue(updatedUser);

    await expect(
      service.updateProfile('user_123', { name: '  Kairos User  ' }),
    ).resolves.toBe(updatedUser);
    expect(usersRepository.updateName).toHaveBeenCalledWith(
      'user_123',
      'Kairos User',
    );
  });

  it('returns not found when the authenticated user no longer exists', async () => {
    usersRepository.updateName.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.updateProfile('missing_user', { name: 'Kai' }),
    ).rejects.toThrow('User not found');
  });
});
