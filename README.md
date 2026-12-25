# Kairos — AI-Powered Personal Productivity Agent

<p align="center">
  <strong>Organize your tasks. Plan with clarity. Make every moment count.</strong>
  <br/>
  An AI-powered personal assistant that turns conversations into actions.
  <br/><br/>
  <a href="https://thekairos-keys.vercel.app">Live Demo</a>
  ·
  <a href="https://github.com/KaungSat3203">GitHub</a>
</p>

---

## Overview

**Kairos** is an AI-powered personal productivity application designed to help individuals manage their daily responsibilities through an intelligent AI assistant.

Unlike traditional productivity applications that primarily rely on manual input and predefined workflows, Kairos introduces an AI agent that can interact with application features and perform actions on behalf of users.

Users can communicate with their assistant using natural language to manage tasks, organize events, and keep track of their schedules.

The goal is to move beyond simply storing information and create a more intuitive way of managing everyday activities through AI.

### Live Application

**[https://thekairos-keys.vercel.app](https://thekairos-keys.vercel.app)**

---

## Screenshots

<img width="1875" height="897" alt="image" src="https://github.com/user-attachments/assets/fa231409-120a-4221-b6a3-ac07bfdc90e7" />


### Dashboard
<img width="1876" height="884" alt="image" src="https://github.com/user-attachments/assets/c3fc491d-b4b2-43f2-ae54-58d33ba535c6" />


### AI Assistant
<img width="1886" height="897" alt="image" src="https://github.com/user-attachments/assets/bb207a86-5395-4c94-9102-5495f18d8689" />


### Task Management
<img width="1887" height="898" alt="image" src="https://github.com/user-attachments/assets/e977f7cc-6279-4436-bbf5-b49c70dab6e7" />


### Daily Planning
<img width="1887" height="897" alt="image" src="https://github.com/user-attachments/assets/9e8500d9-a74b-4652-8f08-046445173458" />


### Profile & Personalization

<img width="1874" height="899" alt="image" src="https://github.com/user-attachments/assets/035c91d6-02d4-489a-8c1f-43fbd8f78f89" />

<img width="1873" height="890" alt="image" src="https://github.com/user-attachments/assets/4d8da689-eb58-4b04-90b1-8b01df332940" />

<img width="1876" height="896" alt="image" src="https://github.com/user-attachments/assets/e2f6258d-0060-4d9d-9bfa-b3adf025e19a" />


---

## Core Features

### 1. AI Personal Assistant

The central feature of Kairos is its conversational AI agent.

- Natural language interaction with an AI assistant.
- AI tool calling to execute application-level actions.
- Manage tasks and events through conversations.
- Persistent conversation history.
- Customizable assistant name and personality.

Rather than acting as a simple chatbot, the assistant is designed to interact with the application's functionality and help users accomplish actual tasks.

### 2. Task Management

- Create, update, and delete tasks.
- Modify task due dates.
- Mark tasks as completed.
- Track pending and completed activities.
- Manage responsibilities through both the interface and AI assistant.

### 3. Event Management

- Create and manage events.
- Update event information.
- Keep track of upcoming schedules.
- Organize important dates and commitments.

### 4. Daily Planning

- Chronological organization of tasks and events.
- Overview of upcoming responsibilities.
- Visibility into overdue and completed activities.
- Centralized daily planning experience.

### 5. Dashboard

A centralized overview of personal productivity, providing quick access to important activities, tasks, events, and the AI assistant.

### 6. Authentication & Personalization

- User registration and login.
- JWT-based authentication.
- Access and refresh token management.
- Personalized AI assistant settings.
- Configurable assistant name and personality.

---

## System Architecture

Kairos follows a **client-server architecture** organized as a monorepo, with a dedicated frontend, backend API, database, and external AI integration.

### High-Level Architecture

<img width="2480" height="2284" alt="image" src="https://github.com/user-attachments/assets/15e6d5ec-fe1b-418a-b2da-9096a8844b08" />


### Architecture Responsibilities

| Component | Responsibility |
|---|---|
| Next.js | User interface, client-side interactions, and application experience |
| NestJS | REST API, request handling, business logic, and application modules |
| Authentication | User identity verification and token-based access control |
| Tasks Module | Task-related business operations |
| Events Module | Event-related business operations |
| AI Agent Module | AI interaction, model communication, and tool execution |
| Prisma ORM | Database access and data persistence |
| Neon PostgreSQL | Persistent application data storage |
| Groq API | LLM inference and AI-powered responses |

### AI Agent Execution Flow

One of the most important architectural aspects of Kairos is how the AI assistant interacts with the application.

The AI assistant is designed around tool calling, allowing the model to request application-level operations instead of simply generating text.

<img width="2645" height="2240" alt="image" src="https://github.com/user-attachments/assets/05278fa8-502e-48a1-bc54-5a9e5b74873b" />


**Key design principle:** The LLM is responsible for understanding user intent and deciding which available tool to invoke. The backend remains responsible for executing business operations, enforcing application rules, and accessing the database.

This separation prevents the AI model from becoming the application's database or business-logic layer.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js |
| Programming Language | TypeScript |
| Backend Framework | NestJS |
| Database | PostgreSQL |
| Database ORM | Prisma |
| AI Integration | Groq API |
| Authentication | JWT (Access & Refresh Tokens) |
| Frontend Deployment | Vercel |
| Backend Deployment | Render |
| Database Hosting | Neon |

---

## Backend Architecture

The backend uses NestJS's modular architecture to separate application responsibilities and maintain a clear boundary between API handling, business logic, and data persistence.

The general request flow is:

```text
HTTP Request
     |
     v
Controller
     |
     v
Service
     |
     v
Repository / Data Access
     |
     v
Prisma ORM
     |
     v
PostgreSQL
```

**Controller Layer**

Responsible for handling incoming HTTP requests, validating input through the application's request-validation mechanisms, and returning responses.

**Service Layer**

Contains business logic and coordinates application operations.

**Repository / Data Access Layer**

Encapsulates database operations and separates persistence concerns from business logic.

**Prisma**

Provides type-safe database access and manages communication with PostgreSQL.

This separation makes individual components easier to maintain, test, and extend.

---

## Authentication & Security

Kairos uses token-based authentication to protect user-specific resources.

The authentication system uses:

- JWT access tokens for authenticated API requests.
- Refresh tokens to support continued authenticated sessions.
- Protected backend endpoints.
- User-specific resource access.

Authentication is handled by the backend, while the frontend manages the authenticated user experience.

User-specific data access is an important part of the application design: users should only be able to access and modify resources belonging to their own accounts.

---

## Database & Persistence

Kairos uses PostgreSQL hosted on Neon, with Prisma as its ORM.

The database provides persistent storage for the application's main resources, including:

- User accounts.
- Tasks.
- Events.
- AI conversations and messages.
- User preferences and assistant personalization.

Prisma provides a structured data-access layer between the NestJS application and PostgreSQL.

---

## Deployment Architecture

Kairos uses separate deployment environments for the frontend, backend, and database.

<img width="2094" height="865" alt="image" src="https://github.com/user-attachments/assets/29dceb91-227a-478e-910e-d00417e11500" />



| Service | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | Neon PostgreSQL |
| AI Inference | Groq |

---

## Engineering Focus

Kairos was developed with an emphasis on practical full-stack engineering and integrating AI capabilities into a real application.

Key engineering areas explored during development include:

- **Modular backend architecture:** Separating controllers, services, and data-access responsibilities.
- **API design:** Building RESTful endpoints for application resources.
- **Database integration:** Implementing persistent storage using PostgreSQL and Prisma.
- **Authentication:** Implementing JWT-based authentication with access and refresh tokens.
- **AI integration:** Connecting an external LLM provider to a backend application.
- **AI tool calling:** Enabling an AI assistant to interact with application functionality.
- **Frontend-backend communication:** Connecting a Next.js client to a separately deployed NestJS API.
- **Deployment:** Deploying and configuring a full-stack application across multiple hosting services.

---

## Future Improvements

Areas for continued development include:

- More advanced AI agent capabilities.
- Intelligent task prioritization and scheduling.
- Context-aware daily planning.
- Productivity analytics and personalized insights.
- Deeper calendar integrations.
- Expanded AI-powered automation.

---

## About the Project

Kairos was built as a personal portfolio project to explore the intersection of full-stack software engineering and practical AI agent development.

The project reflects an interest in building software where AI does more than generate responses: it can understand user intent, interact with application functionality, and help users accomplish meaningful tasks.

---

## Author

**Kaung Sat Linn**

Computer Science Graduate | Full-Stack Developer

- GitHub: [@KaungSat3203](https://github.com/KaungSat3203)
- LinkedIn: [Kaung Sat Linn](https://linkedin.com/in/kaungsat-linn)
- Portfolio: [kaungsatlinn.vercel.app](https://kaungsatlinn.vercel.app)

---

<p align="center">
  <i>Kairos — The right moment to get things done.</i>
</p>
