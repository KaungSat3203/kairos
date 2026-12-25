import { EventsRepository } from './events.repository.js';

describe('EventsRepository scheduling conflict checks', () => {
  const userId = 'user_123';
  const startAt = new Date('2026-12-25T09:00:00.000Z');
  const endAt = new Date('2026-12-25T10:00:00.000Z');
  let transaction: {
    $queryRaw: ReturnType<typeof vi.fn>;
    event: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };
  let prisma: {
    $transaction: ReturnType<typeof vi.fn>;
    event: {
      findMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
    };
  };
  let repository: EventsRepository;

  beforeEach(() => {
    transaction = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      event: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
        create: vi.fn().mockResolvedValue({ id: 'event_new' }),
        update: vi.fn().mockResolvedValue({ id: 'event_existing' }),
      },
    };
    prisma = {
      $transaction: vi.fn(
        (operation: (tx: typeof transaction) => Promise<unknown>) =>
          operation(transaction),
      ),
      event: {
        findMany: vi.fn(),
        count: vi.fn(),
        update: vi.fn(),
        findUnique: vi.fn(),
      },
    };
    repository = new EventsRepository(prisma as never);
  });

  it('takes a per-user transaction lock before checking and creating', async () => {
    await repository.createIfAvailable(userId, {
      title: 'New event',
      startAt,
      endAt,
    });

    expect(transaction.$queryRaw).toHaveBeenCalledTimes(1);
    const [queryParts, lockUserId] = transaction.$queryRaw.mock.calls[0];
    const lockQuery = queryParts.join('');
    expect(lockQuery).toContain('WITH schedule_lock AS MATERIALIZED');
    expect(lockQuery).toContain('SELECT 1 AS locked');
    expect(lockQuery).toContain('FROM schedule_lock');
    expect(lockUserId).toBe(userId);
    expect(transaction.event.findMany).toHaveBeenCalledWith({
      where: {
        userId,
        status: 'scheduled',
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      select: { id: true, title: true, startAt: true, endAt: true },
    });
    expect(transaction.event.create).toHaveBeenCalledWith({
      data: { userId, title: 'New event', startAt, endAt },
    });
  });

  it.each([
    {
      label: 'partial overlap',
      existingStart: new Date('2026-12-25T09:30:00.000Z'),
      existingEnd: new Date('2026-12-25T10:30:00.000Z'),
      overlaps: true,
    },
    {
      label: 'complete overlap',
      existingStart: startAt,
      existingEnd: endAt,
      overlaps: true,
    },
    {
      label: 'new range contained inside existing event',
      existingStart: new Date('2026-12-25T08:00:00.000Z'),
      existingEnd: new Date('2026-12-25T11:00:00.000Z'),
      overlaps: true,
    },
    {
      label: 'existing event contained inside new range',
      existingStart: new Date('2026-12-25T09:15:00.000Z'),
      existingEnd: new Date('2026-12-25T09:45:00.000Z'),
      overlaps: true,
    },
    {
      label: 'back-to-back range',
      existingStart: endAt,
      existingEnd: new Date('2026-12-25T11:00:00.000Z'),
      overlaps: false,
    },
  ])('applies strict overlap bounds for $label', async (scenario) => {
    const existing = {
      id: 'existing',
      startAt: scenario.existingStart,
      endAt: scenario.existingEnd,
    };
    transaction.event.findMany.mockImplementation(async ({ where }) => {
      const matches =
        existing.startAt < where.startAt.lt &&
        existing.endAt > where.endAt.gt &&
        where.userId === userId &&
        where.status === 'scheduled';
      return matches ? [{ id: existing.id }] : [];
    });

    const result = await repository.createIfAvailable(userId, {
      title: 'New event',
      startAt,
      endAt,
    });

    expect(result.conflicts).toHaveLength(scenario.overlaps ? 1 : 0);
    expect(transaction.event.create).toHaveBeenCalledTimes(
      scenario.overlaps ? 0 : 1,
    );
  });

  it('uses strict overlap bounds so back-to-back events are allowed', async () => {
    await repository.createIfAvailable(userId, {
      title: 'Back-to-back event',
      startAt,
      endAt,
    });

    const { where } = transaction.event.findMany.mock.calls[0][0];
    expect(where.startAt).toEqual({ lt: endAt });
    expect(where.endAt).toEqual({ gt: startAt });
  });

  it('checks only scheduled events belonging to this user', async () => {
    await repository.createIfAvailable('other_user', {
      title: 'Other user event',
      startAt,
      endAt,
    });

    expect(transaction.event.findMany.mock.calls[0][0].where).toMatchObject({
      userId: 'other_user',
      status: 'scheduled',
    });
  });

  it('lists only scheduled events for the requested owner', async () => {
    transaction.event.findMany.mockResolvedValue([]);

    await repository.findAll(userId, undefined, true);

    expect(prisma.event.findMany).toHaveBeenCalledWith({
      where: { userId, status: 'scheduled' },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    });
  });

  it('excludes the current event when validating an update', async () => {
    const updatedStartAt = new Date('2026-12-25T10:00:00.000Z');
    const updatedEndAt = new Date('2026-12-25T11:00:00.000Z');
    transaction.event.findUnique.mockResolvedValue({
      id: 'event_existing',
      userId,
      status: 'scheduled',
      startAt,
      endAt,
    });

    await repository.updateIfAvailable(userId, 'event_existing', {
      title: 'Moved event',
      startAt: updatedStartAt,
      endAt: updatedEndAt,
    });

    expect(transaction.event.findUnique).toHaveBeenCalledWith({
      where: { id: 'event_existing', userId },
    });
    expect(transaction.event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { not: 'event_existing' },
        }),
      }),
    );
  });

  it('does not update terminal events', async () => {
    transaction.event.findUnique.mockResolvedValue({
      id: 'event_cancelled',
      userId,
      status: 'cancelled',
      startAt,
      endAt,
    });

    await expect(
      repository.updateIfAvailable(userId, 'event_cancelled', {
        title: 'Cancelled event',
        startAt,
        endAt,
      }),
    ).resolves.toBeNull();

    expect(transaction.event.findMany).not.toHaveBeenCalled();
    expect(transaction.event.update).not.toHaveBeenCalled();
  });

  it('does not treat a title-only edit as rescheduling', async () => {
    transaction.event.findUnique.mockResolvedValue({
      id: 'event_existing',
      userId,
      status: 'scheduled',
      startAt,
      endAt,
    });

    await repository.updateIfAvailable(userId, 'event_existing', {
      title: 'Renamed event',
      startAt,
      endAt,
    });

    expect(transaction.event.findMany).not.toHaveBeenCalled();
  });

  it('cancels using both event and owner ids', async () => {
    await repository.cancel(userId, 'event_123');

    expect(prisma.event.update).toHaveBeenCalledWith({
      where: { id: 'event_123', userId, status: 'scheduled' },
      data: { status: 'cancelled' },
    });
  });

  it('lists only scheduled events that have not ended for Active Plans', async () => {
    const now = new Date('2026-12-25T10:00:00.000Z');
    await repository.findActiveForPlanned(userId, now);

    expect(prisma.event.findMany).toHaveBeenCalledWith({
      where: { userId, status: 'scheduled', endAt: { gt: now } },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    });
  });

  it('paginates past events with outcomes and scopes results to owner', async () => {
    const now = new Date('2026-12-25T10:00:00.000Z');
    prisma.event.findMany.mockResolvedValue([]);
    prisma.event.count.mockResolvedValue(12);

    await expect(
      repository.findActivityForPlanned(userId, now, { skip: 10, take: 10 }),
    ).resolves.toEqual({ data: [], total: 12 });
    const where = {
      userId,
      OR: [{ endAt: { lte: now } }, { status: 'cancelled' }],
    };
    expect(prisma.event.findMany).toHaveBeenCalledWith({
      where,
      skip: 10,
      take: 10,
      orderBy: [{ endAt: 'desc' }, { id: 'desc' }],
    });
    expect(prisma.event.count).toHaveBeenCalledWith({ where });
  });

  it('retrieves an event using both event and owner ids', async () => {
    prisma.event.findUnique.mockResolvedValue({ id: 'event_123' });

    await repository.findById(userId, 'event_123');

    expect(prisma.event.findUnique).toHaveBeenCalledWith({
      where: { id: 'event_123', userId },
    });
  });
});
