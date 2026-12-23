# KAIROS — Complete Project Guide & Development Handoff

**Project name:** Kairos  
**Project type:** AI-powered Personal Productivity Assistant  
**Project status:** Early development / MVP  
**Backend:** NestJS + TypeScript  
**Database:** PostgreSQL (Neon)  
**ORM:** Prisma 7  
**Frontend:** Next.js + TypeScript (planned)  

---

# 1. Project Overview

## 1.1 What is Kairos?

Kairos is an AI-powered personal productivity companion designed to help people manage their tasks, organize their days, track their goals, and improve their productivity.

The name Kairos comes from the ancient Greek concept of the *right or opportune moment*.

The central idea is to build an intelligent assistant that doesn't simply respond to messages but actively helps users make progress toward their goals.

Kairos should eventually understand a user's priorities, help them decide what to work on, organize their schedules, and provide useful insights about their productivity.

It should feel like having a personal productivity assistant rather than simply using another task-management application.

## 1.2 The Problem Kairos Solves

People often struggle with:

- Managing too many tasks.
- Deciding what to prioritize.
- Organizing their daily schedules.
- Remembering long-term goals.
- Maintaining consistency with habits.
- Understanding where their time goes.
- Turning intentions into actionable plans.

Traditional task-management applications provide tools to store and organize tasks, but they generally require users to manage everything themselves.

Kairos aims to make that experience more intelligent.

Instead of simply asking users to organize everything manually, Kairos should help them think, plan, prioritize, and take action.

## 1.3 Core Product Philosophy

Kairos should follow these principles:

1. **AI as an assistant, not just a chatbot.** The AI should be able to interact with application features through controlled tools.
2. **User-controlled automation.** Important actions should require user approval.
3. **Context-aware assistance.** Kairos should eventually understand tasks, goals, preferences, and previous interactions.
4. **Practical productivity.** Focus on helping users accomplish meaningful work rather than adding unnecessary features.
5. **Incremental development.** Build a reliable foundation before introducing complicated AI capabilities.

---

# 2. Product Features

## 2.1 MVP Features

The initial version should focus on the following features.

### A. Authentication

Users should be able to:

- Register an account.
- Log in.
- Log out.
- Access their personal information.
- Maintain private tasks and conversations.

Each user's data must be isolated.

### B. Task Management

Users should be able to:

- Create tasks.
- Retrieve all their tasks.
- Retrieve a specific task.
- Update tasks.
- Delete tasks.
- Mark tasks as completed.
- Add descriptions.
- Set priorities.
- Set due dates.

Tasks are the first major domain feature of Kairos.

### C. AI Chat Assistant

Users should be able to communicate naturally with Kairos.

Example:

"Help me organize my day. I need to finish my portfolio, study Go, and apply for two jobs."

The assistant should understand the request and eventually use application tools to retrieve or manage tasks.

### D. AI Task Management

The AI should eventually support requests such as:

- "Create a task to study NestJS tomorrow."
- "Show me my incomplete tasks."
- "Mark my portfolio task as completed."
- "What should I work on next?"

The AI must interact with backend services through predefined tools.

It must never have unrestricted database access.

### E. Daily Planning

Kairos should eventually generate a proposed daily plan using:

- Existing tasks.
- Due dates.
- Task priorities.
- Available time.
- User preferences.

The user should review and approve the plan before it is executed.

---

# 3. Long-Term Product Roadmap

These features are not required for the first MVP.

| Feature | Description | Priority |
|---|---|---|
| Daily planning | AI-generated daily schedules | High |
| Goals | Create and track long-term goals | High |
| Habits | Track recurring activities | Medium |
| Habit analytics | Analyze consistency and progress | Medium |
| Productivity memory | Remember useful user preferences and context | High |
| Daily reviews | Summarize daily accomplishments | Medium |
| Weekly reviews | Analyze weekly productivity | Medium |
| Smart prioritization | Recommend what to work on next | High |
| Calendar integration | Connect external calendars | Later |
| Advanced agent workflows | Multi-step autonomous workflows | Later |
| Multi-agent architecture | Multiple specialized AI agents | Later |

Do not implement all of these immediately.

The goal is to build a stable MVP and expand it gradually.

---

# 4. Technology Stack

## Backend

| Technology | Purpose |
|---|---|
| NestJS | Backend application framework |
| TypeScript | Programming language |
| PostgreSQL | Relational database |
| Neon | Managed PostgreSQL hosting |
| Prisma ORM | Database access and schema management |
| JWT | Authentication |
| class-validator | Request validation |
| class-transformer | Request transformation |
| Swagger | API documentation |
| Vitest | Testing |

## Frontend

| Technology | Purpose |
|---|---|
| Next.js | Frontend framework |
| TypeScript | Programming language |
| Tailwind CSS | Styling |
| React | UI development |

## AI Architecture

Initially:
- Direct LLM API integration.
- Tool/function calling.
- Backend-controlled execution.

Later:
- LangGraph.js for complex workflows.
- Approval checkpoints.
- State management across agent execution.
- Multi-step planning and reasoning.

## Infrastructure — Later

- Docker.
- Redis.
- BullMQ.
- Background jobs.
- CI/CD pipelines.

---

# 5. System Architecture

Kairos should use a modular backend architecture.

The backend should separate HTTP handling, business logic, database access, and AI orchestration.

## 5.1 High-Level Architecture

```text
                  USER
                   |
                   v
             NEXT.JS FRONTEND
                   |
                   v
              NESTJS API
                   |
          +--------+---------+
          |                  |
          v                  v
     AUTH MODULE         TASK MODULE
          |                  |
          |                  v
          |             TASK SERVICE
          |                  |
          |                  v
          |            TASK REPOSITORY
          |                  |
          +--------+---------+
                   |
                   v
              PRISMA ORM
                   |
                   v
             POSTGRESQL
                NEON


             AI ASSISTANT
                   |
                   v
              AI MODULE
                   |
                   v
             LLM PROVIDER
                   |
                   v
            TOOL CALL REQUEST
                   |
                   v
          NESTJS TOOL EXECUTION
                   |
                   v
          SERVICE / BUSINESS LOGIC
                   |
                   v
                DATABASE
```

## 5.2 Backend Layer Responsibilities

### Controller

Responsible for:
- Receiving HTTP requests.
- Reading request parameters.
- Validating and passing request data.
- Returning responses.

Controllers should remain lightweight.

They should not contain business logic or database queries.

### Service

Responsible for:
- Business logic.
- Validating business rules.
- Coordinating repository operations.
- Handling application-level decisions.

### Repository

Responsible for:
- Database queries.
- Creating records.
- Updating records.
- Retrieving records.
- Deleting records.

Repositories should isolate Prisma queries from the business logic.

### Module

Responsible for grouping related functionality and defining dependency injection.

For example, the TasksModule should contain the task controller, service, and repository.

### PrismaService

Responsible for:
- Creating the Prisma Client.
- Managing the database connection.
- Connecting when the application starts.
- Disconnecting when the application shuts down.

---

# 6. AI Agent Architecture

This is one of the most important architectural decisions in Kairos.

The AI must not directly access PostgreSQL.

Instead, it should use predefined tools exposed by the backend.

Example workflow:

```text
User:
"Create a task to learn Prisma tomorrow."

             |
             v

        AI ASSISTANT
             |
             v

      Understand Intent
             |
             v

      Select Tool:
      create_task
             |
             v

      Generate Arguments
      {
        "title": "Learn Prisma",
        "dueDate": "..."
      }
             |
             v

       NESTJS BACKEND
             |
             v

       Validate Arguments
             |
             v

       Verify User Identity
             |
             v

       Execute Task Service
             |
             v

       Save Through Repository
             |
             v

       POSTGRESQL
             |
             v

       Return Tool Result
             |
             v

       AI Generates Response
             |
             v

       USER
```

## 6.1 Important Security Rules

- Never give the LLM unrestricted database access.
- Never trust arguments generated by an LLM.
- Validate all tool arguments.
- Enforce user ownership for every database operation.
- Prevent users from accessing other users' tasks.
- Log important tool executions.
- Handle failures and timeouts.
- Prevent duplicate writes where appropriate.
- Require approval for consequential actions.

## 6.2 AI Tools — Initial Set

| Tool | Purpose |
|---|---|
| create_task | Create a task |
| get_tasks | Retrieve tasks |
| get_task | Retrieve one task |
| update_task | Update a task |
| complete_task | Mark a task complete |
| delete_task | Delete a task |

These tools should call the same services used by the normal REST API.

Do not duplicate business logic inside the AI module.

---

# 7. Database Design

PostgreSQL is the primary database.

Prisma manages the schema and database operations.

The following is the proposed long-term data model.

## 7.1 Users

Stores account information.

Fields:
- id
- email
- passwordHash
- name
- createdAt
- updatedAt

## 7.2 Tasks

Stores user tasks.

Fields:
- id
- userId
- title
- description
- completed
- priority
- dueDate
- createdAt
- updatedAt

Relationship:
- One user has many tasks.

## 7.3 Goals

Stores long-term goals.

Fields:
- id
- userId
- title
- description
- targetDate
- status
- createdAt
- updatedAt

Relationship:
- One user has many goals.

## 7.4 Habits

Stores recurring activities.

Fields:
- id
- userId
- name
- description
- frequency
- createdAt
- updatedAt

## 7.5 Habit Logs

Stores habit completion history.

Fields:
- id
- habitId
- completedAt
- notes

## 7.6 Conversations

Stores AI conversations.

Fields:
- id
- userId
- title
- createdAt
- updatedAt

## 7.7 Messages

Stores individual messages.

Fields:
- id
- conversationId
- role
- content
- createdAt

Roles may include:
- user
- assistant
- tool

## 7.8 Memories

Stores structured, useful information about users.

Fields:
- id
- userId
- category
- content
- createdAt
- updatedAt

Important distinction:

Chat history is not the same as structured memory.

Chat history records what was said. Memory stores useful information that may improve future assistance.

## 7.9 Daily Plans

Stores AI-generated daily plans.

Fields:
- id
- userId
- date
- status
- createdAt
- updatedAt

## 7.10 Plan Items

Stores individual activities within a daily plan.

Fields:
- id
- dailyPlanId
- taskId
- startTime
- endTime
- position
- status

These tables should be introduced gradually.

Do not create the entire database schema before the corresponding features are implemented.

---

# 8. Current Development Environment

The development environment is:

- OS: Windows with WSL2.
- Terminal: Ubuntu through WSL.
- Editor: VS Code with Remote WSL.
- Node.js: v22.
- Package manager: npm.
- Backend project directory: `~/kairos/backend`.
- Database: Neon PostgreSQL.

The project uses TypeScript with NodeNext module resolution.

Important convention:

Local TypeScript imports use `.js` extensions.

Example:

```typescript
import { TasksService } from './tasks.service.js';
```

Do not randomly remove these extensions.

---

# 9. Current Project Structure

The backend currently has the following general structure:

```text
kairos/
│
├── backend/
│   │
│   ├── prisma/
│   │   ├── schema/
│   │   │   ├── schema.prisma
│   │   │   └── task.prisma
│   │   │
│   │   └── migrations/
│   │
│   ├── prisma7.config.ts
│   ├── .env
│   ├── package.json
│   │
│   └── src/
│       │
│       ├── main.ts
│       ├── app.module.ts
│       │
│       ├── prisma/
│       │   ├── prisma.module.ts
│       │   └── prisma.service.ts
│       │
│       ├── tasks/
│       │   ├── dto/
│       │   │   └── create-task.dto.ts
│       │   │
│       │   ├── tasks.controller.ts
│       │   ├── tasks.service.ts
│       │   ├── tasks.repository.ts
│       │   ├── tasks.module.ts
│       │   ├── task.interface.ts
│       │   ├── tasks.controller.spec.ts
│       │   └── tasks.service.spec.ts
│       │
│       └── observe/
│           └── ...
│
└── frontend/
    └── (planned)
```

The exact directory structure should be inspected before rebuilding or modifying files.

---

# 10. Current Implementation Progress

## 10.1 Completed

### NestJS Setup

- Created the NestJS backend.
- Application starts successfully.
- TasksModule is registered.
- PrismaModule is registered.
- Task routes are mapped.

### Prisma Setup

- Installed Prisma 7.
- Installed Prisma Client.
- Installed Prisma PostgreSQL adapter.
- Installed `pg`.
- Configured multi-file Prisma schema.
- Configured `prisma7.config.ts`.
- Generated Prisma Client.
- Created the first migration.

### Database Setup

- Created a Neon PostgreSQL database.
- Connected Prisma CLI to Neon.
- Successfully applied the task migration.
- Confirmed that the database schema is in sync.

### Task Feature

Implemented:
- POST `/tasks`
- GET `/tasks`

Created:
- TasksController
- TasksService
- TasksRepository
- CreateTaskDto
- PrismaService
- PrismaModule

## 10.2 Current Prisma Schema

`prisma/schema/schema.prisma`

```prisma
generator client {
  provider = "prisma-client"
  output   = "../../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}
```

`prisma/schema/task.prisma`

```prisma
model Task {
  id          String   @id @default(cuid())
  title       String
  description String?
  completed   Boolean  @default(false)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}
```

Note: This is an initial prototype schema. It does not yet include user authentication or user ownership.

## 10.3 Current Prisma Configuration

`prisma7.config.ts`

```typescript
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
```

## 10.4 Current PrismaService

`src/prisma/prisma.service.ts`

```typescript
import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL!,
    });

    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

## 10.5 Current PrismaModule

`src/prisma/prisma.module.ts`

```typescript
import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
```

## 10.6 Current TasksRepository

`src/tasks/tasks.repository.ts`

```typescript
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateTaskDto } from './dto/create-task.dto.js';

@Injectable()
export class TasksRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: CreateTaskDto) {
    return this.prisma.task.create({
      data: {
        title: data.title,
        description: data.description,
      },
    });
  }

  async findAll() {
    return this.prisma.task.findMany({
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
}
```

## 10.7 Current TasksService

`src/tasks/tasks.service.ts`

```typescript
import { Injectable } from '@nestjs/common';
import { TasksRepository } from './tasks.repository.js';
import { CreateTaskDto } from './dto/create-task.dto.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly tasksRepository: TasksRepository,
  ) {}

  create(createTaskDto: CreateTaskDto) {
    return this.tasksRepository.create(createTaskDto);
  }

  findAll() {
    return this.tasksRepository.findAll();
  }
}
```

## 10.8 Current TasksController

`src/tasks/tasks.controller.ts`

```typescript
import { Body, Controller, Get, Post } from '@nestjs/common';
import { TasksService } from './tasks.service.js';
import { CreateTaskDto } from './dto/create-task.dto.js';

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  create(@Body() createTaskDto: CreateTaskDto) {
    return this.tasksService.create(createTaskDto);
  }

  @Get()
  findAll() {
    return this.tasksService.findAll();
  }
}
```

## 10.9 Current TasksModule

```typescript
import { Module } from '@nestjs/common';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { TasksRepository } from './tasks.repository.js';
import { PrismaModule } from '../prisma/prisma.module.js';

@Module({
  imports: [PrismaModule],
  controllers: [TasksController],
  providers: [TasksService, TasksRepository],
})
export class TasksModule {}
```

## 10.10 Current main.ts

```typescript
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule, ObserveInstrument } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });

  await app.listen(process.env.PORT ?? 3000);
}

await bootstrap();
```

---

# 11. Known Database Connection Problem

**Important: The database connection problem is unresolved. Do not assume it is fixed.**

The backend compiles and starts successfully, but creating a task through the API currently fails.

Example request:

```bash
curl -X POST http://localhost:3000/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"Learn Prisma","description":"Connect Kairos to PostgreSQL"}'
```

Response:

```json
{
  "statusCode": 500,
  "message": "Internal server error"
}
```

NestJS logs:

```text
PrismaClientKnownRequestError
code: ETIMEDOUT
meta: {
  modelName: 'Task'
}
clientVersion: '7.10.1'
```

## 11.1 What Has Been Verified

| Check | Result |
|---|---|
| NestJS compilation | Successful |
| NestJS application startup | Successful |
| `.env` loading | Verified |
| Neon hostname | Correct |
| TCP port 5432 | Reachable |
| TLS handshake | Successful |
| Prisma package versions | Compatible |
| Prisma migration | Successful |
| Direct `pg` query with default address selection | ETIMEDOUT |
| Direct `pg` query forced to IPv4 | Successful |
| Prisma `Task.count()` at runtime | Successful (0 tasks) |

Installed packages:

```text
prisma                 7.10.1
@prisma/client         7.10.1
@prisma/adapter-pg     7.10.1
pg                     8.23.1
```

## 11.2 Important Observations

The following tests have already been performed:

1. A Node.js command confirmed the Neon hostname is loaded from `.env`.
2. `nc -vz` successfully connected to Neon on port 5432.
3. `openssl s_client -starttls postgres` successfully negotiated TLS 1.3 and verified the certificate.
4. A direct `pg` query using default Node address selection failed with `ETIMEDOUT`; forcing IPv4 made it succeed.
5. The same direct `pg` test also failed after switching from the pooled hostname to the direct hostname.
6. IPv4 addresses accepted TCP connections; IPv6 connection attempts failed with `ENETUNREACH` in this runtime.
7. `npx prisma migrate status` and `prisma db execute` successfully connected through the Prisma CLI.
8. A Prisma `Task.count()` query succeeded after constraining the runtime PostgreSQL socket to IPv4.

The migration output showed:

```text
Datasource "db": PostgreSQL database "neondb",
schema "public" at
"ep-lucky-star-bon1tuq2.c-11.us-east-2.aws.neon.tech"

Already in sync, no schema change or pending migration was found.
```

## 11.3 SSL Warning

The PostgreSQL driver also prints:

```text
The SSL modes 'prefer', 'require', and 'verify-ca'
are treated as aliases for 'verify-full'.
```

This is a warning about future driver behavior. It has not been established as the cause of the timeout.

Do not confuse this warning with the actual `ETIMEDOUT` error.

## 11.4 Root Cause and Resolution

Node DNS returned both IPv4 and IPv6 addresses for Neon, but this runtime has no working IPv6 route. Node's automatic mixed-family socket selection timed out, even though IPv4 connections worked. The hostname, credentials, schema, and TLS handshake were not the cause.

`src/prisma/prisma.service.ts` now supplies Prisma's `pg` adapter with a socket that selects IPv4. This is scoped to PostgreSQL connections and leaves the Prisma CLI configuration and URL unchanged. A runtime `Task.count()` and the e2e application test pass with this fix.

The Node `pg` SSL-mode warning remains informational and was not the cause of the timeout. Keep the IPv4 socket behavior only while the deployed runtime lacks IPv6 connectivity; if that environment changes, verify whether it can be removed.

---

# 12. Development Roadmap

Once the database connection is working, continue in this order.

## Phase 1 — Stabilize Backend Foundation

- [x] Fix Neon runtime connection.
- [x] Verify Prisma Client queries.
- [x] Test task creation.
- [x] Test task retrieval.
- [x] Enable global request validation.
- [x] Improve error handling.
- [x] Add structured logging.
- [x] Add database configuration validation.

Transient Prisma connectivity and pool-acquisition failures return HTTP 503 with a generic message. Other Prisma errors retain Nest's default exception handling.
Application logs are JSON records. HTTP completion events include the method, route template, status, and duration; database-unavailable events include the Prisma error code. Request bodies, raw URLs, and credentials are not logged.
`PrismaService` validates `DATABASE_URL` at startup: it must be a PostgreSQL URL with a hostname and database name. Validation errors never include the connection string.

## Phase 2 — Complete Task Management

- [x] GET `/tasks/:id`
- [x] PATCH `/tasks/:id`
- [x] DELETE `/tasks/:id`
- [x] Complete task endpoint or update functionality.
- [x] Add task priority.
- [x] Add task due dates.
- [x] Add pagination and filtering.
- [x] Add unit and integration tests.

`PATCH /tasks/:id` accepts partial title, description, and completion updates. An empty patch returns 400, `description: null` clears the description, and an unknown task returns 404.
`DELETE /tasks/:id` returns 204 when a task is deleted and 404 when it does not exist.
Tasks accept `low`, `medium`, or `high` priority on create and update; omitted priorities default to `medium`.
Task due dates use the calendar format `YYYY-MM-DD` on create and update; `PATCH` with `dueDate: null` clears the date.
`GET /tasks` supports page-based pagination (`page` defaults to 1; `limit` defaults to 20 and is capped at 100) and the `completed=true|false` filter. It returns `{ data, meta }`, with page, limit, total, and totalPages metadata.
Unit tests run with `npm test` and route-level tests with `npm run test:e2e`. The database-backed task integration test runs with `DATABASE_INTEGRATION_URL` set to a disposable PostgreSQL database, then `npm run test:integration`; it cleans up its uniquely named test task.
Task ownership is enforced at the database and service/repository layers. Every task has a required `userId` foreign key with cascade deletion; list, get, update, and delete operations include the authenticated JWT subject.
`POST /auth/register` accepts `email`, `password`, and `name`. Email is normalized to lowercase; passwords use salted Node `scrypt` hashes stored in `passwordHash`; successful responses exclude password fields. Duplicate emails return 409.
`POST /auth/login` accepts `email` and `password`, verifies the salted password hash, and returns an `accessToken` plus public user fields. Unknown emails and wrong passwords return the same 401 response. Tokens use HS256 and expire after `JWT_EXPIRES_IN_SECONDS` (default 900); `JWT_SECRET` is required in production and must contain at least 32 characters.
Task routes require `Authorization: Bearer <accessToken>`. Missing, malformed, invalid, or expired tokens return 401. The JWT subject is available to controllers through `@CurrentUser()`.

## Phase 3 — Authentication

- [x] Create User model.
- [x] Implement registration.
- [x] Implement login.
- [x] Hash passwords.
- [x] Implement JWT authentication.
- [x] Add authentication guards.
- [x] Add user ownership to tasks.
- [x] Test access isolation.

## Phase 4 — AI Assistant

- [x] Create AI module.
- [x] Integrate an LLM provider.
- [x] Implement conversation management.
- [x] Store messages in PostgreSQL.
- [x] Implement tool calling.
- [x] Implement create_task tool.
- [x] Implement get_tasks tool.
- [x] Implement get_task tool.
- [x] Implement update_task tool.
- [x] Implement complete_task tool.
- [x] Implement tool execution logging.
- [x] Add error handling and approval flows.

The initial AI module adds the protected `POST /ai/chat` route and a user-scoped chat service boundary. Until an LLM provider is configured, it returns an explicit 501 `AI provider is not configured` response and does not call the database or fabricate output.
AI integration uses the official `openai` SDK through `OpenAiProvider`. Set `AI_PROVIDER=groq`, `GROQ_API_KEY`, and optionally `GROQ_MODEL` (default `openai/gpt-oss-20b`) to use Groq's Responses API. Groq tool-call requests replay the input and tool-call history because the Groq Responses API is stateless. OpenAI remains the default provider; configure `OPENAI_API_KEY` and optionally `OPENAI_MODEL` (default `gpt-4o-mini`) to use it. Provider failures and empty responses return a generic 502, with a 30-second request timeout. See `backend/.env.example` for the variable names.
Conversation management provides owner-scoped create, list, get, and delete endpoints under `/ai/conversations`. Conversations belong to a user and default to the title `New conversation` when no title is supplied.
AI chat messages are stored with `conversationId`, `role`, `content`, and `createdAt`. `POST /ai/chat` creates a conversation when one is not supplied, verifies owner scope for an existing conversation, stores the user message, and stores the assistant reply after a successful provider response. Conversation get responses include ordered messages.
OpenAI function calls are executed through a typed backend `AiToolRegistry`. Tool arguments are JSON-parsed and validated before use. `get_tasks` and `get_task` call `TasksService` with the authenticated user ID, so AI queries remain owner-scoped. Tool results are returned as `function_call_output`, and unknown or malformed tools become tool errors rather than database operations.
Consequential AI task writes require `approved: true` in `create_task`, `update_task`, and `complete_task` arguments. Provider failures return generic 502 responses, malformed or unapproved tool calls return generic 400 tool errors, and repeated function-call loops stop after four provider turns.
Every AI tool execution logs a structured `ai_tool_execution` event with tool name, user ID, success, duration, and an HTTP/error code on failure. Raw tool arguments and response payloads are intentionally excluded.
The `create_task` tool validates title, description, priority, and calendar due date arguments, then delegates to `TasksService.create(userId, dto)` so the task is always assigned to the authenticated user.
The `update_task` tool requires a task ID and at least one patch field. It validates title, nullable description, completion, priority, and nullable calendar due-date values, then delegates to `TasksService.update(userId, id, dto)`.

## Phase 5 — Frontend

- [x] Set up Next.js.
- [x] Build authentication screens.
- [x] Build dashboard.
- [x] Build task management interface.
- [x] Build AI chat interface.
- [x] Connect frontend to backend.
- [x] Implement loading, error, and empty states.

The Next.js frontend is in `frontend/`. It provides `/login`, `/register`, and `/dashboard` screens. Login and registration call the Nest backend at `NEXT_PUBLIC_API_URL`; login stores the access token and public user in `localStorage`, and the dashboard redirects unauthenticated users to `/login`.
The dashboard loads owner-scoped tasks from `GET /tasks`, supports create via `POST /tasks`, toggle-completion via `PATCH /tasks/:id`, and delete via `DELETE /tasks/:id`. It includes loading, error, and empty states. Task API calls include the stored bearer token automatically.

## Phase 6 — Productivity Intelligence

- [ ] Goals module.
- [ ] Habits module.
- [ ] Daily planning.
- [ ] AI-generated plans.
- [ ] Plan approval.
- [ ] Daily reviews.
- [ ] Productivity insights.
- [ ] Structured user memory.

---

# 13. Engineering Standards

These rules should be followed throughout development.

## Architecture

- Keep controllers lightweight.
- Keep business logic in services.
- Keep database operations in repositories.
- Use dependency injection.
- Organize code by feature/module.
- Avoid putting everything in `main.ts` or `app.module.ts`.
- Avoid unnecessary abstractions.

## TypeScript

- Use strict typing.
- Avoid `any` unless absolutely necessary.
- Use DTOs for incoming requests.
- Validate external input.
- Use consistent naming conventions.
- Preserve NodeNext `.js` import specifiers.

## Database

- Use Prisma migrations.
- Never manually modify the production database schema without corresponding migration files.
- Keep schema definitions organized.
- Use database transactions when multiple operations must succeed together.
- Enforce user ownership at the service/repository boundary.

## Testing

Use Vitest, which is already installed in the project.

Test:
- Successful operations.
- Invalid inputs.
- Missing resources.
- Unauthorized access.
- Database errors.
- Unexpected API behavior.

Tests should verify expected and unexpected behaviors, not simply whether a function executes.

## Security

- Never commit `.env`.
- Never expose credentials.
- Hash passwords.
- Protect private endpoints.
- Validate AI-generated tool arguments.
- Enforce user-level data isolation.
- Avoid logging sensitive information.

---

# 14. Instructions for GitHub Copilot

The following instructions are particularly important.

You are assisting with the development of Kairos, an AI-powered personal productivity application.

Your responsibility is to help develop this application according to the architecture, requirements, and development principles described in this document.

Follow these instructions:

### 1. Understand Before Modifying

Before making changes:
- Inspect the existing repository.
- Understand the current architecture.
- Inspect package versions.
- Inspect the Prisma schema.
- Inspect existing modules and their dependencies.
- Identify what has already been implemented.

Do not assume that the project is empty.

### 2. Work Incrementally

Do not attempt to implement the entire application at once.

Work feature by feature.

For each feature:
1. Explain the purpose.
2. Explain the architecture.
3. Identify the files that need to be created or modified.
4. Implement the feature.
5. Run the relevant tests.
6. Verify the build.
7. Explain what was accomplished.

### 3. Explain Engineering Decisions

I am using this project to improve my backend engineering skills.

Do not simply generate code.

Explain:
- Why a particular approach is used.
- Why a particular module exists.
- How dependencies are connected.
- How requests flow through the application.
- How database operations work.
- What alternative approaches exist.
- What trade-offs are involved.

### 4. Preserve the Architecture

Use NestJS modular architecture.

Follow:

```text
Controller
    |
    v
Service
    |
    v
Repository
    |
    v
Prisma
    |
    v
PostgreSQL
```

Do not bypass layers without a good reason.

### 5. Avoid Unnecessary Complexity

Do not introduce:
- Microservices.
- Multi-agent architecture.
- Complex event-driven infrastructure.
- Redis.
- BullMQ.
- LangGraph.
- Unnecessary abstractions.

Unless a specific requirement justifies them.

Build the simplest reliable implementation first.

### 6. Be Careful With Database Changes

Before modifying Prisma schemas:
- Inspect the existing schema.
- Understand current migrations.
- Avoid deleting existing migration history.
- Generate migrations with meaningful names.
- Ensure the schema and generated Prisma Client remain consistent.

### 7. Troubleshoot With Evidence

When errors occur:
- Read the actual error.
- Identify the likely root cause.
- Check the relevant configuration.
- Use the smallest diagnostic test that distinguishes possible causes.
- Avoid giving long lists of unrelated commands.
- Do not repeatedly ask for information already provided.
- Do not change several things simultaneously.

Prefer simple, targeted troubleshooting.

### 8. Maintain Project Documentation

Keep documentation updated as architecture evolves.

Important documents should include:
- README.md
- docs/architecture.md
- docs/database.md
- docs/ai-agent-architecture.md
- docs/api.md

Do not document features as completed when they are only planned.

---

# 15. Immediate Starting Instructions for Copilot

Start by inspecting the existing Kairos repository.

Do not immediately rewrite the application.

Your first task is to:

1. Inspect the entire backend structure.
2. Inspect the installed dependencies and versions.
3. Inspect the Prisma configuration and generated client.
4. Inspect the current task module.
5. Inspect the environment-loading process.
6. Verify the IPv4-scoped Neon runtime connection fix when changing database configuration.

The resolved connection issue was caused by Node's mixed-family socket selection in a runtime without IPv6 routing. The Prisma runtime now selects IPv4. Pay attention to this behavior when changing the database configuration:

- Prisma CLI successfully connecting to Neon for migrations.
- Default Node.js `pg` connections timing out while forced-IPv4 connections succeed.
- The NestJS Prisma runtime succeeding with its IPv4-scoped socket.

The current application already has a working NestJS startup and a partially implemented task feature.

First produce a concise assessment of the current state, identify any architectural or configuration problems, and propose a minimal recovery plan.

**Do not start rewriting files until the assessment is complete and the proposed changes are explained.**

After resolving the database connection, continue development from Phase 1 of the roadmap.

---

# 16. Final Product Vision

Kairos should eventually become more than a task manager.

Imagine opening Kairos in the morning and saying:

"Good morning. Help me organize today."

Kairos understands:
- What tasks are unfinished.
- Which deadlines are approaching.
- What goals the user is working toward.
- How much time is available.
- What the user has prioritized previously.

It proposes a realistic daily plan.

The user reviews and approves it.

During the day, Kairos helps manage tasks, provides reminders, and adjusts recommendations when circumstances change.

At the end of the day, it helps the user reflect on what was accomplished and what should happen next.

The long-term vision is a personal productivity agent that helps people make better use of their time and consistently move toward meaningful goals.

**The guiding principle: Kairos should help users find and make the right moment for meaningful action.**