import { Test, TestingModule } from '@nestjs/testing';
import { TasksService } from './tasks.service.js';
import { TasksController } from './tasks.controller.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { JwtService } from '../auth/jwt.service.js';

describe('TasksController', () => {
  const user = { sub: 'user_123', email: 'kai@example.com' };
  let controller: TasksController;
  let tasksService: {
    create: ReturnType<typeof vi.fn>;
    findAll: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    tasksService = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TasksController],
      providers: [
        { provide: TasksService, useValue: tasksService },
        JwtAuthGuard,
        { provide: JwtService, useValue: { verify: vi.fn() } },
      ],
    }).compile();

    controller = module.get<TasksController>(TasksController);
  });

  it('delegates task creation to the service', async () => {
    const task = { id: 'task_123', title: 'Read a book' };
    const data = { title: task.title };
    tasksService.create.mockResolvedValue(task);

    await expect(controller.create(data, user)).resolves.toBe(task);
    expect(tasksService.create).toHaveBeenCalledWith(user.sub, data);
  });

  it('delegates task listing query options to the service', async () => {
    const query = { page: 2, limit: 5, completed: false };
    const result = {
      data: [],
      meta: { page: 2, limit: 5, total: 0, totalPages: 0 },
    };
    tasksService.findAll.mockResolvedValue(result);

    await expect(controller.findAll(query, user)).resolves.toBe(result);
    expect(tasksService.findAll).toHaveBeenCalledWith(user.sub, query);
  });

  it('delegates task lookup to the service', async () => {
    const task = { id: 'task_123', title: 'Read a book' };
    tasksService.findById.mockResolvedValue(task);

    await expect(controller.findOne(task.id, user)).resolves.toBe(task);
    expect(tasksService.findById).toHaveBeenCalledWith(user.sub, task.id);
  });

  it('delegates task updates to the service', async () => {
    const task = { id: 'task_123', title: 'Updated title' };
    const data = { title: task.title };
    tasksService.update.mockResolvedValue(task);

    await expect(controller.update(task.id, data, user)).resolves.toBe(task);
    expect(tasksService.update).toHaveBeenCalledWith(user.sub, task.id, data);
  });

  it('delegates task deletion to the service', async () => {
    tasksService.remove.mockResolvedValue(undefined);

    await expect(controller.remove('task_123', user)).resolves.toBeUndefined();
    expect(tasksService.remove).toHaveBeenCalledWith(user.sub, 'task_123');
  });
});
