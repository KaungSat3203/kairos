import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ExecutionContext } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { Prisma } from './../src/generated/prisma/client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { TasksRepository } from './../src/tasks/tasks.repository.js';
import { UsersRepository } from './../src/auth/users.repository.js';
import { PasswordService } from './../src/auth/password.service.js';
import { JwtService } from './../src/auth/jwt.service.js';
import { JwtAuthGuard } from './../src/auth/jwt-auth.guard.js';
import { ConversationsRepository } from './../src/ai/conversations.repository.js';
import { MessagesRepository } from './../src/ai/messages.repository.js';
import { AiToolRegistry } from './../src/ai/ai-tool.registry.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            sub: 'user_123',
            email: 'kai@example.com',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('/ (GET)', () => {
    const stdout = vi.spyOn(process.stdout, 'write');

    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!')
      .then(() => {
        const record = stdout.mock.calls
          .map(([chunk]) =>
            typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString(),
          )
          .find((line) => line.includes('"event":"http_request_completed"'));

        expect(record).toBeDefined();
        expect(JSON.parse(record!)).toMatchObject({
          event: 'http_request_completed',
          method: 'GET',
          route: '/',
          statusCode: 200,
          context: 'HttpLoggingInterceptor',
        });
      })
      .finally(() => stdout.mockRestore());
  });

  it('/tasks (POST) rejects an invalid title', () => {
    return request(app.getHttpServer())
      .post('/tasks')
      .send({ title: 42 })
      .expect(400);
  });

  it('/tasks (POST) rejects an invalid priority', () => {
    return request(app.getHttpServer())
      .post('/tasks')
      .send({ title: 'A valid task title', priority: 'urgent' })
      .expect(400);
  });

  it('/tasks (POST) rejects an invalid calendar date', () => {
    return request(app.getHttpServer())
      .post('/tasks')
      .send({ title: 'A valid task title', dueDate: '2026-02-30' })
      .expect(400);
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('AI chat scaffold (e2e)', () => {
  let app: INestApplication<App>;
  let conversationsRepository: {
    create: ReturnType<typeof vi.fn>;
    findAll: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    conversationsRepository = {
      create: vi.fn().mockResolvedValue({
        id: 'conversation_123',
        title: 'Organize my tasks',
      }),
      findAll: vi.fn(),
      findById: vi.fn(),
      delete: vi.fn(),
    };
    const messagesRepository = {
      create: vi.fn().mockResolvedValue({ id: 'message_123' }),
      findByConversation: vi.fn(),
    };
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(ConversationsRepository)
      .useValue(conversationsRepository)
      .overrideProvider(MessagesRepository)
      .useValue(messagesRepository)
      .overrideProvider(AiToolRegistry)
      .useValue({
        definitions: vi.fn().mockReturnValue([]),
        execute: vi.fn(),
      })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            sub: 'user_123',
            email: 'kai@example.com',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('reports that the provider is not configured', () => {
    return request(app.getHttpServer())
      .post('/ai/chat')
      .send({ message: 'Organize my tasks' })
      .expect(501)
      .expect({
        statusCode: 501,
        message: 'AI provider is not configured',
        error: 'Not Implemented',
      });
  });

  it('rejects invalid chat input', () => {
    return request(app.getHttpServer())
      .post('/ai/chat')
      .send({ message: '   ' })
      .expect(400);
  });

  it('creates and lists owner-scoped conversations', async () => {
    conversationsRepository.create.mockResolvedValue({
      id: 'conversation_123',
      userId: 'user_123',
      title: 'Daily plan',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    conversationsRepository.findAll.mockResolvedValue([
      {
        id: 'conversation_123',
        userId: 'user_123',
        title: 'Daily plan',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);

    const createResponse = await request(app.getHttpServer())
      .post('/ai/conversations')
      .send({ title: 'Daily plan' })
      .expect(201);
    expect(createResponse.body).toMatchObject({
      id: 'conversation_123',
      title: 'Daily plan',
    });
    expect(conversationsRepository.create).toHaveBeenCalledWith(
      'user_123',
      'Daily plan',
    );

    const listResponse = await request(app.getHttpServer())
      .get('/ai/conversations')
      .expect(200);
    expect(listResponse.body).toHaveLength(1);
    expect(conversationsRepository.findAll).toHaveBeenCalledWith('user_123');
  });

  it('returns 404 for another or unknown conversation', () => {
    conversationsRepository.findById.mockResolvedValue(null);
    return request(app.getHttpServer())
      .get('/ai/conversations/other-conversation')
      .expect(404)
      .expect({
        statusCode: 404,
        message: 'Conversation not found',
        error: 'Not Found',
      });
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Task authentication guard (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(TasksRepository)
      .useValue({
        findAll: vi.fn().mockResolvedValue({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        }),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('rejects task access without a bearer token', () => {
    return request(app.getHttpServer()).get('/tasks').expect(401).expect({
      statusCode: 401,
      message: 'Authentication required',
      error: 'Unauthorized',
    });
  });

  it('rejects task access with an invalid bearer token', () => {
    return request(app.getHttpServer())
      .get('/tasks')
      .set('Authorization', 'Bearer invalid-token')
      .expect(401)
      .expect({
        statusCode: 401,
        message: 'Invalid or expired access token',
        error: 'Unauthorized',
      });
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Registration (e2e)', () => {
  let app: INestApplication<App>;
  let usersRepository: {
    create: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    usersRepository = {
      create: vi.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(UsersRepository)
      .useValue(usersRepository)
      .overrideProvider(PasswordService)
      .useValue({
        hash: vi.fn().mockResolvedValue('scrypt:test-salt:test-key'),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('registers a normalized user without returning a password hash', async () => {
    usersRepository.create.mockResolvedValue({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: '  Kai@Example.com ',
        password: 'a-strong-password',
        name: '  Kai  ',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
    });
    expect(response.body.password).toBeUndefined();
    expect(response.body.passwordHash).toBeUndefined();
    expect(usersRepository.create).toHaveBeenCalledWith({
      email: 'kai@example.com',
      passwordHash: 'scrypt:test-salt:test-key',
      name: 'Kai',
    });
  });

  it('rejects invalid registration input', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'not-an-email',
        password: 'short',
        name: ' ',
      })
      .expect(400);
    expect(usersRepository.create).not.toHaveBeenCalled();
  });

  it('returns 409 for an existing email', () => {
    usersRepository.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    return request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'kai@example.com',
        password: 'a-strong-password',
        name: 'Kai',
      })
      .expect(409)
      .expect({
        statusCode: 409,
        message: 'Email already registered',
        error: 'Conflict',
      });
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Login (e2e)', () => {
  let app: INestApplication<App>;
  let usersRepository: {
    findByEmail: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    usersRepository = {
      findByEmail: vi.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(UsersRepository)
      .useValue(usersRepository)
      .overrideProvider(PasswordService)
      .useValue({
        verify: vi.fn(),
      })
      .overrideProvider(JwtService)
      .useValue({
        sign: vi.fn().mockResolvedValue('signed-access-token'),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('returns public user data for valid credentials', async () => {
    usersRepository.findByEmail.mockResolvedValue({
      id: 'user_123',
      email: 'kai@example.com',
      name: 'Kai',
      passwordHash: 'scrypt:stored',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const passwordService = app.get(PasswordService) as unknown as {
      verify: ReturnType<typeof vi.fn>;
    };
    passwordService.verify.mockResolvedValue(true);

    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: '  Kai@Example.com ',
        password: 'a-strong-password',
      })
      .expect(200);

    expect(response.body).toMatchObject({
      accessToken: 'signed-access-token',
      user: {
        id: 'user_123',
        email: 'kai@example.com',
        name: 'Kai',
      },
    });
    expect(response.body.passwordHash).toBeUndefined();
  });

  it('returns 401 for invalid credentials', async () => {
    usersRepository.findByEmail.mockResolvedValue(null);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'missing@example.com',
        password: 'a-strong-password',
      })
      .expect(401)
      .expect({
        statusCode: 401,
        message: 'Invalid email or password',
        error: 'Unauthorized',
      });
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Task listing (e2e)', () => {
  let app: INestApplication<App>;
  let tasksRepository: {
    findAll: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    tasksRepository = {
      findAll: vi.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(TasksRepository)
      .useValue(tasksRepository)
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            sub: 'user_123',
            email: 'kai@example.com',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('returns paginated results and applies the completed filter', async () => {
    const result = {
      data: [
        {
          id: 'task_123',
          title: 'Read a book',
          description: null,
          completed: false,
          priority: 'medium',
          dueDate: '2026-12-31',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      meta: {
        page: 2,
        limit: 2,
        total: 5,
        totalPages: 3,
      },
    };
    tasksRepository.findAll.mockResolvedValue(result);

    const response = await request(app.getHttpServer())
      .get('/tasks?page=2&limit=2&completed=false')
      .expect(200);

    expect(response.body).toEqual(result);
    expect(tasksRepository.findAll).toHaveBeenCalledWith('user_123', {
      page: 2,
      limit: 2,
      completed: false,
    });
  });

  it('rejects invalid pagination and completion query values', async () => {
    await request(app.getHttpServer()).get('/tasks?page=0').expect(400);
    await request(app.getHttpServer()).get('/tasks?limit=101').expect(400);
    await request(app.getHttpServer())
      .get('/tasks?completed=maybe')
      .expect(400);
    expect(tasksRepository.findAll).not.toHaveBeenCalled();
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Task creation (e2e)', () => {
  let app: INestApplication<App>;
  let tasksRepository: {
    create: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    tasksRepository = {
      create: vi.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(TasksRepository)
      .useValue(tasksRepository)
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            sub: 'user_123',
            email: 'kai@example.com',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('accepts and returns the requested priority', async () => {
    tasksRepository.create.mockResolvedValue({
      id: 'task_123',
      title: 'Important task',
      description: null,
      completed: false,
      priority: 'high',
      dueDate: '2026-12-31',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const response = await request(app.getHttpServer())
      .post('/tasks')
      .send({
        title: 'Important task',
        priority: 'high',
        dueDate: '2026-12-31',
      })
      .expect(201);

    expect(response.body.priority).toBe('high');
    expect(response.body.dueDate).toBe('2026-12-31');
    expect(tasksRepository.create).toHaveBeenCalledWith('user_123', {
      title: 'Important task',
      priority: 'high',
      dueDate: '2026-12-31',
    });
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Database errors (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(TasksRepository)
      .useValue({
        create: vi.fn().mockRejectedValue(
          new Prisma.PrismaClientKnownRequestError('Connection timed out', {
            code: 'ETIMEDOUT',
            clientVersion: 'test',
          }),
        ),
        findAll: vi.fn(),
      })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            sub: 'user_123',
            email: 'kai@example.com',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('returns 503 without exposing database error details', () => {
    const stdout = vi.spyOn(process.stdout, 'write');

    return request(app.getHttpServer())
      .post('/tasks')
      .send({ title: 'A valid task title' })
      .expect(503)
      .expect({
        statusCode: 503,
        message: 'Database temporarily unavailable',
        error: 'Service Unavailable',
      })
      .then(() => {
        const record = stdout.mock.calls
          .map(([chunk]) =>
            typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString(),
          )
          .find((line) => line.includes('"event":"database_unavailable"'));

        expect(record).toBeDefined();
        expect(JSON.parse(record!)).toMatchObject({
          event: 'database_unavailable',
          prismaCode: 'ETIMEDOUT',
          context: 'PrismaExceptionFilter',
        });
      })
      .finally(() => stdout.mockRestore());
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Task retrieval (e2e)', () => {
  let app: INestApplication<App>;
  let tasksRepository: {
    findById: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    tasksRepository = {
      findById: vi.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(TasksRepository)
      .useValue(tasksRepository)
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            sub: 'user_123',
            email: 'kai@example.com',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('returns the task when it exists', async () => {
    const task = {
      id: 'task_123',
      title: 'Read a book',
      description: null,
      completed: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    tasksRepository.findById.mockResolvedValue(task);

    const response = await request(app.getHttpServer())
      .get(`/tasks/${task.id}`)
      .expect(200);

    expect(response.body).toMatchObject({
      id: task.id,
      title: task.title,
      completed: false,
    });
  });

  it('returns 404 when the task does not exist', () => {
    tasksRepository.findById.mockResolvedValue(null);

    return request(app.getHttpServer())
      .get('/tasks/missing-task')
      .expect(404)
      .expect({
        statusCode: 404,
        message: 'Task not found',
        error: 'Not Found',
      });
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Task updates (e2e)', () => {
  let app: INestApplication<App>;
  let tasksRepository: {
    update: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    tasksRepository = {
      update: vi.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(TasksRepository)
      .useValue(tasksRepository)
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            sub: 'user_123',
            email: 'kai@example.com',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('updates provided fields and allows clearing the description', async () => {
    const updatedTask = {
      id: 'task_123',
      title: 'Updated title',
      description: null,
      completed: true,
      priority: 'high',
      dueDate: '2026-12-31',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    tasksRepository.update.mockResolvedValue(updatedTask);

    const response = await request(app.getHttpServer())
      .patch('/tasks/task_123')
      .send({
        title: updatedTask.title,
        description: null,
        completed: true,
        priority: 'high',
        dueDate: '2026-12-31',
      })
      .expect(200);

    expect(response.body).toMatchObject({
      id: updatedTask.id,
      title: updatedTask.title,
      description: null,
      completed: true,
      priority: 'high',
      dueDate: '2026-12-31',
    });
  });

  it('allows clearing the due date with null', async () => {
    tasksRepository.update.mockResolvedValue({
      id: 'task_123',
      title: 'Important task',
      description: null,
      completed: false,
      priority: 'medium',
      dueDate: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    });

    const response = await request(app.getHttpServer())
      .patch('/tasks/task_123')
      .send({ dueDate: null })
      .expect(200);

    expect(response.body.dueDate).toBeNull();
    expect(tasksRepository.update).toHaveBeenCalledWith(
      'user_123',
      'task_123',
      {
        dueDate: null,
      },
    );
  });

  it('rejects an empty patch', () => {
    return request(app.getHttpServer())
      .patch('/tasks/task_123')
      .send({})
      .expect(400);
  });

  it('allows updating only the task priority', async () => {
    tasksRepository.update.mockResolvedValue({
      id: 'task_123',
      title: 'Important task',
      description: null,
      completed: false,
      priority: 'high',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    });

    const response = await request(app.getHttpServer())
      .patch('/tasks/task_123')
      .send({ priority: 'high' })
      .expect(200);

    expect(response.body.priority).toBe('high');
    expect(tasksRepository.update).toHaveBeenCalledWith(
      'user_123',
      'task_123',
      {
        priority: 'high',
      },
    );
  });

  it('returns 404 when Prisma reports that the task does not exist', () => {
    tasksRepository.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );

    return request(app.getHttpServer())
      .patch('/tasks/missing-task')
      .send({ title: 'Updated title' })
      .expect(404)
      .expect({
        statusCode: 404,
        message: 'Task not found',
        error: 'Not Found',
      });
  });

  afterEach(async () => {
    await app.close();
  });
});

describe('Task deletion (e2e)', () => {
  let app: INestApplication<App>;
  let tasksRepository: {
    delete: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    tasksRepository = {
      delete: vi.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(TasksRepository)
      .useValue(tasksRepository)
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            sub: 'user_123',
            email: 'kai@example.com',
          };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('deletes the task and returns no content', async () => {
    tasksRepository.delete.mockResolvedValue({ id: 'task_123' });

    const response = await request(app.getHttpServer())
      .delete('/tasks/task_123')
      .expect(204);

    expect(response.text).toBe('');
    expect(tasksRepository.delete).toHaveBeenCalledWith('user_123', 'task_123');
  });

  it('returns 404 when the task does not exist', () => {
    tasksRepository.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );

    return request(app.getHttpServer())
      .delete('/tasks/missing-task')
      .expect(404)
      .expect({
        statusCode: 404,
        message: 'Task not found',
        error: 'Not Found',
      });
  });

  afterEach(async () => {
    await app.close();
  });
});
