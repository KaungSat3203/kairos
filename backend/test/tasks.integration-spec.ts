import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

const integrationDatabaseUrl = process.env.DATABASE_INTEGRATION_URL;
if (!integrationDatabaseUrl) {
  throw new Error(
    'DATABASE_INTEGRATION_URL must point to a disposable PostgreSQL database',
  );
}
process.env.DATABASE_URL = integrationDatabaseUrl;
process.env.JWT_SECRET =
  process.env.JWT_SECRET ??
  'integration-test-jwt-secret-with-at-least-32-characters';

describe('Tasks database integration', () => {
  let app: INestApplication<App>;
  const suffix = randomUUID();
  const ownerEmail = `owner-a-${suffix}@example.com`;
  const otherEmail = `owner-b-${suffix}@example.com`;
  const password = 'a-strong-password';
  const taskTitle = `Database integration ${suffix}`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('creates, reads, updates, lists, and deletes a task through the real database', async () => {
    const registerAndLogin = async (email: string) => {
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email,
          password,
          name: 'Access Isolation Test',
        })
        .expect(201);

      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password })
        .expect(200);

      const accessToken = loginResponse.body.accessToken;
      if (typeof accessToken !== 'string') {
        throw new Error('Login did not return an access token');
      }
      return accessToken;
    };

    const ownerToken = await registerAndLogin(ownerEmail);
    const otherToken = await registerAndLogin(otherEmail);

    const createResponse = await request(app.getHttpServer())
      .post('/tasks')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: taskTitle,
        priority: 'high',
        dueDate: '2026-12-31',
      })
      .expect(201);
    const taskId: unknown = createResponse.body.id;

    if (typeof taskId !== 'string') {
      throw new Error('Task creation did not return a task ID');
    }

    expect(createResponse.body).toMatchObject({
      title: taskTitle,
      completed: false,
      priority: 'high',
      dueDate: '2026-12-31',
    });

    const getResponse = await request(app.getHttpServer())
      .get(`/tasks/${taskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(getResponse.body.id).toBe(taskId);

    const updateResponse = await request(app.getHttpServer())
      .patch(`/tasks/${taskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ completed: true, dueDate: null })
      .expect(200);
    expect(updateResponse.body).toMatchObject({
      completed: true,
      dueDate: null,
    });

    const listResponse = await request(app.getHttpServer())
      .get('/tasks?page=1&limit=100&completed=true')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(listResponse.body.data).toContainEqual(
      expect.objectContaining({ id: taskId }),
    );

    await request(app.getHttpServer())
      .get(`/tasks/${taskId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/tasks/${taskId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ title: 'Cross-user update' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/tasks/${taskId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);

    const otherListResponse = await request(app.getHttpServer())
      .get('/tasks')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200);
    expect(otherListResponse.body.data).not.toContainEqual(
      expect.objectContaining({ id: taskId }),
    );

    await request(app.getHttpServer())
      .delete(`/tasks/${taskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
    await request(app.getHttpServer())
      .get(`/tasks/${taskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
  });

  afterAll(async () => {
    if (app) {
      try {
        await app.get(PrismaService).task.deleteMany({
          where: { title: taskTitle },
        });
        await app
          .get(PrismaService)
          .user.deleteMany({
            where: { email: { in: [ownerEmail, otherEmail] } },
          });
      } finally {
        await app.close();
      }
    }
  });
});
