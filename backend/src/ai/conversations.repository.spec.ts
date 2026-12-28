import { ConversationsRepository } from './conversations.repository.js';

describe('ConversationsRepository pending task deletion', () => {
  const userId = 'user_123';
  const conversationId = 'conversation_123';
  const taskId = 'task_123';
  const now = new Date('2026-12-28T02:00:00.000Z');
  let transaction: {
    conversation: { updateMany: ReturnType<typeof vi.fn> };
    task: {
      findFirst: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
  };
  let prisma: {
    $transaction: ReturnType<typeof vi.fn>;
    conversation: { findUnique: ReturnType<typeof vi.fn> };
  };
  let repository: ConversationsRepository;

  beforeEach(() => {
    transaction = {
      conversation: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      task: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ title: 'Prepare for interview' }),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    prisma = {
      $transaction: vi.fn(
        (operation: (tx: typeof transaction) => Promise<unknown>) =>
          operation(transaction),
      ),
      conversation: { findUnique: vi.fn() },
    };
    repository = new ConversationsRepository(prisma as never);
  });

  it('deletes only an owner-scoped task and clears its active confirmation atomically', async () => {
    await expect(
      repository.confirmPendingTaskDeletion(
        userId,
        conversationId,
        taskId,
        now,
      ),
    ).resolves.toEqual({
      status: 'deleted',
      title: 'Prepare for interview',
    });

    expect(transaction.conversation.updateMany).toHaveBeenCalledWith({
      where: {
        id: conversationId,
        userId,
        pendingTaskDeletionId: taskId,
        pendingTaskDeletionExpiresAt: { gt: now },
      },
      data: {
        pendingTaskDeletionId: null,
        pendingTaskDeletionExpiresAt: null,
      },
    });
    expect(transaction.task.findFirst).toHaveBeenCalledWith({
      where: { id: taskId, userId },
      select: { title: true },
    });
    expect(transaction.task.deleteMany).toHaveBeenCalledWith({
      where: { id: taskId, userId },
    });
  });

  it('does not delete when the pending confirmation is no longer active', async () => {
    transaction.conversation.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      repository.confirmPendingTaskDeletion(
        userId,
        conversationId,
        taskId,
        now,
      ),
    ).resolves.toEqual({ status: 'not_pending' });

    expect(transaction.task.findFirst).not.toHaveBeenCalled();
    expect(transaction.task.deleteMany).not.toHaveBeenCalled();
  });

  it('clears the confirmation but never deletes a task not owned by the user', async () => {
    transaction.task.findFirst.mockResolvedValue(null);

    await expect(
      repository.confirmPendingTaskDeletion(
        userId,
        conversationId,
        taskId,
        now,
      ),
    ).resolves.toEqual({ status: 'task_not_found' });

    expect(transaction.task.deleteMany).not.toHaveBeenCalled();
  });
});
