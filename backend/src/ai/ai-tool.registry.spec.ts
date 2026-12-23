import { BadRequestException, Logger } from '@nestjs/common';
import { AiToolRegistry } from './ai-tool.registry.js';

describe('AiToolRegistry', () => {
  it('logs successful and failed tool executions without arguments', async () => {
    const logSpy = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const registry = new AiToolRegistry({
      findAll: vi.fn().mockResolvedValue({ data: [], meta: {} }),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    } as never);

    await registry.execute(
      'get_tasks',
      JSON.stringify({ page: 1, limit: 20 }),
      'user_123',
    );
    await expect(
      registry.execute('unknown_tool', '{}', 'user_123'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(logSpy).toHaveBeenCalledWith(
      'AI tool execution completed',
      expect.objectContaining({
        event: 'ai_tool_execution',
        success: true,
        toolName: 'get_tasks',
        userId: 'user_123',
      }),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      'AI tool execution failed',
      expect.objectContaining({
        event: 'ai_tool_execution',
        success: false,
        toolName: 'unknown_tool',
        userId: 'user_123',
        errorCode: '400',
      }),
    );

    logSpy.mockRestore();
    warnSpy.mockRestore();
  });
  it('returns get_tasks and get_task definitions', () => {
    const tasksService = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
    };
    const registry = new AiToolRegistry(tasksService as never);

    expect(registry.definitions().map((tool) => tool.name)).toEqual([
      'get_tasks',
      'get_task',
      'create_task',
      'update_task',
      'complete_task',
    ]);
  });

  it('executes get_tasks through the owner-scoped task service', async () => {
    const tasksService = {
      findAll: vi.fn().mockResolvedValue({ data: [], meta: {} }),
      findById: vi.fn(),
    };
    const registry = new AiToolRegistry(tasksService as never);

    await expect(
      registry.execute(
        'get_tasks',
        JSON.stringify({ page: 2, limit: 5, completed: false }),
        'user_123',
      ),
    ).resolves.toEqual({ data: [], meta: {} });
    expect(tasksService.findAll).toHaveBeenCalledWith('user_123', {
      page: 2,
      limit: 5,
      completed: false,
    });
  });

  it('rejects invalid and unknown tool arguments', async () => {
    const registry = new AiToolRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
    } as never);

    await expect(
      registry.execute('get_task', JSON.stringify({ id: '' }), 'user_123'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      registry.execute('unknown_tool', '{}', 'user_123'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a task through the owner-scoped task service', async () => {
    const task = {
      id: 'task_123',
      title: 'Study NestJS',
      priority: 'high',
      dueDate: '2026-12-31',
    };
    const tasksService = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn().mockResolvedValue(task),
    };
    const registry = new AiToolRegistry(tasksService as never);

    await expect(
      registry.execute(
        'create_task',
        JSON.stringify({
          title: '  Study NestJS  ',
          approved: true,
          description: 'Complete the module',
          priority: 'high',
          dueDate: '2026-12-31',
        }),
        'user_123',
      ),
    ).resolves.toBe(task);
    expect(tasksService.create).toHaveBeenCalledWith('user_123', {
      title: 'Study NestJS',
      description: 'Complete the module',
      priority: 'high',
      dueDate: '2026-12-31',
    });
  });

  it('rejects invalid create_task fields and calendar dates', async () => {
    const registry = new AiToolRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
    } as never);

    await expect(
      registry.execute(
        'create_task',
        JSON.stringify({ title: 'Invalid', priority: 'urgent' }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      registry.execute(
        'create_task',
        JSON.stringify({ title: 'Invalid', dueDate: '2026-02-30' }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates a task with validated partial fields', async () => {
    const task = {
      id: 'task_123',
      title: 'Updated title',
      description: null,
      completed: true,
      priority: 'high',
      dueDate: null,
    };
    const tasksService = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue(task),
    };
    const registry = new AiToolRegistry(tasksService as never);

    await expect(
      registry.execute(
        'update_task',
        JSON.stringify({
          id: 'task_123',
          approved: true,
          title: '  Updated title  ',
          description: null,
          completed: true,
          priority: 'high',
          dueDate: null,
        }),
        'user_123',
      ),
    ).resolves.toBe(task);
    expect(tasksService.update).toHaveBeenCalledWith('user_123', 'task_123', {
      title: 'Updated title',
      description: null,
      completed: true,
      priority: 'high',
      dueDate: null,
    });
  });

  it('rejects empty and invalid update_task patches', async () => {
    const registry = new AiToolRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    } as never);

    await expect(
      registry.execute(
        'update_task',
        JSON.stringify({ id: 'task_123' }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      registry.execute(
        'update_task',
        JSON.stringify({ id: 'task_123', completed: 'yes' }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('completes a task through the owner-scoped update service', async () => {
    const task = {
      id: 'task_123',
      title: 'Study NestJS',
      completed: true,
    };
    const tasksService = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue(task),
    };
    const registry = new AiToolRegistry(tasksService as never);

    await expect(
      registry.execute(
        'complete_task',
        JSON.stringify({ id: 'task_123', approved: true }),
        'user_123',
      ),
    ).resolves.toBe(task);
    expect(tasksService.update).toHaveBeenCalledWith('user_123', 'task_123', {
      completed: true,
    });
  });

  it('rejects missing or extra complete_task arguments', async () => {
    const registry = new AiToolRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    } as never);

    await expect(
      registry.execute('complete_task', '{}', 'user_123'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      registry.execute(
        'complete_task',
        JSON.stringify({
          id: 'task_123',
          approved: true,
          completed: false,
        }),
        'user_123',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires explicit approval for write tools', async () => {
    const registry = new AiToolRegistry({
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    } as never);

    await expect(
      registry.execute(
        'create_task',
        JSON.stringify({ title: 'Study NestJS' }),
        'user_123',
      ),
    ).rejects.toThrow('Task creation requires explicit approval');
    await expect(
      registry.execute(
        'update_task',
        JSON.stringify({ id: 'task_123', title: 'Updated' }),
        'user_123',
      ),
    ).rejects.toThrow('Task update requires explicit approval');
    await expect(
      registry.execute(
        'complete_task',
        JSON.stringify({ id: 'task_123' }),
        'user_123',
      ),
    ).rejects.toThrow('Task completion requires explicit approval');
  });
});
