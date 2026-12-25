import { UsersRepository } from './users.repository.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('UsersRepository', () => {
  it('uses the database default for new assistant names and returns it', async () => {
    const user = {
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      aiName: 'Kairos',
      timeZone: 'UTC',
      timeZoneConfigured: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const prisma = {
      user: {
        create: vi.fn().mockResolvedValue(user),
        findUnique: vi.fn(),
        update: vi.fn(),
      },
    };
    const repository = new UsersRepository(prisma as unknown as PrismaService);

    await expect(
      repository.create({
        email: user.email,
        name: user.name,
        passwordHash: 'password-hash',
      }),
    ).resolves.toBe(user);

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          email: user.email,
          name: user.name,
          passwordHash: 'password-hash',
        },
        select: expect.objectContaining({
          aiName: true,
          timeZoneConfigured: true,
        }),
      }),
    );
  });

  it('only auto-configures the timezone while the profile remains unconfigured', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const repository = new UsersRepository({
      user: { updateMany },
    } as unknown as PrismaService);

    await expect(
      repository.configureTimeZoneIfUnset('user_123', 'Asia/Yangon'),
    ).resolves.toEqual({ count: 1 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'user_123', timeZoneConfigured: false },
      data: { timeZone: 'Asia/Yangon', timeZoneConfigured: true },
    });
  });

  it('creates a Google-only user and external identity atomically', async () => {
    const user = {
      id: 'user_google',
      email: 'kai@example.com',
      name: 'Kai',
    };
    const create = vi.fn().mockResolvedValue(user);
    const prisma = {
      user: { create },
      $transaction: vi.fn(),
    };
    const repository = new UsersRepository(prisma as unknown as PrismaService);

    prisma.$transaction.mockImplementation(
      (operation: (transaction: typeof prisma) => unknown) => operation(prisma),
    );

    await expect(
      repository.createGoogleAccount({
        email: user.email,
        name: user.name,
        subject: 'google-subject',
      }),
    ).resolves.toBe(user);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          email: user.email,
          name: user.name,
          passwordHash: null,
          oauthIdentities: {
            create: { provider: 'google', subject: 'google-subject' },
          },
        },
      }),
    );
  });

  it('links a Google identity transactionally and returns the safe user record', async () => {
    const user = {
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
    };
    const create = vi.fn().mockResolvedValue({ user });
    const transaction = {
      oAuthIdentity: { create },
    };
    const prisma = {
      $transaction: vi.fn(
        (operation: (tx: typeof transaction) => unknown) =>
          operation(transaction),
      ),
    };
    const repository = new UsersRepository(prisma as unknown as PrismaService);

    await expect(
      repository.linkGoogleIdentity('user_123', 'google-subject'),
    ).resolves.toBe(user);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          provider: 'google',
          subject: 'google-subject',
          userId: 'user_123',
        },
      }),
    );
  });

  it("retrieves only the authenticated user's assistant context", async () => {
    const prisma = {
      user: {
        create: vi.fn(),
        findUnique: vi.fn().mockResolvedValue({
          aiName: 'Friday',
          timeZone: 'Asia/Yangon',
          assistantPersonality: 'calm',
          assistantResponseStyle: 'concise',
          assistantLanguage: 'Burmese',
          timeFormat: 'twenty_four_hour',
          dateFormat: 'year_month_day',
        }),
        update: vi.fn(),
      },
    };
    const repository = new UsersRepository(prisma as unknown as PrismaService);

    await expect(repository.findAssistantContext('user_123')).resolves.toEqual({
      aiName: 'Friday',
      timeZone: 'Asia/Yangon',
      assistantPersonality: 'calm',
      assistantResponseStyle: 'concise',
      assistantLanguage: 'Burmese',
      timeFormat: 'twenty_four_hour',
      dateFormat: 'year_month_day',
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user_123' },
      select: {
        aiName: true,
        timeZone: true,
        assistantPersonality: true,
        assistantResponseStyle: true,
        assistantLanguage: true,
        timeFormat: true,
        dateFormat: true,
      },
    });
  });
});
