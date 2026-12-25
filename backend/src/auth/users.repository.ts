import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AssistantLanguage,
  AssistantPersonality,
  AssistantResponseStyle,
  DateFormat,
  TimeFormat,
  WeekStart,
} from './profile-preferences.js';

const safeUserSelect = {
  id: true,
  email: true,
  name: true,
  aiName: true,
  timeZone: true,
  timeZoneConfigured: true,
  assistantPersonality: true,
  assistantResponseStyle: true,
  assistantLanguage: true,
  timeFormat: true,
  dateFormat: true,
  weekStartsOn: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: {
    email: string;
    passwordHash: string | null;
    name: string;
    timeZone?: string;
    timeZoneConfigured?: boolean;
  }) {
    return this.prisma.user.create({
      data,
      select: {
        id: true,
        email: true,
        name: true,
        aiName: true,
        timeZone: true,
        timeZoneConfigured: true,
        assistantPersonality: true,
        assistantResponseStyle: true,
        assistantLanguage: true,
        timeFormat: true,
        dateFormat: true,
        weekStartsOn: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        aiName: true,
        timeZone: true,
        timeZoneConfigured: true,
        assistantPersonality: true,
        assistantResponseStyle: true,
        assistantLanguage: true,
        timeFormat: true,
        dateFormat: true,
        weekStartsOn: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async findSafeById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: safeUserSelect,
    });
  }

  async findGoogleIdentity(subject: string) {
    const identity = await this.prisma.oAuthIdentity.findUnique({
      where: { provider_subject: { provider: 'google', subject } },
      select: { user: { select: safeUserSelect } },
    });
    return identity?.user ?? null;
  }

  createGoogleAccount(data: {
    email: string;
    name: string;
    subject: string;
  }) {
    return this.prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        passwordHash: null,
        oauthIdentities: {
          create: { provider: 'google', subject: data.subject },
        },
      },
      select: safeUserSelect,
    });
  }

  linkGoogleIdentity(userId: string, subject: string) {
    return this.prisma.$transaction(async (transaction) => {
      const identity = await transaction.oAuthIdentity.create({
        data: { provider: 'google', subject, userId },
        select: { user: { select: safeUserSelect } },
      });
      return identity.user;
    });
  }

  async updateProfile(
    id: string,
    data: {
      name?: string;
      timeZone?: string;
      timeZoneConfigured?: boolean;
      aiName?: string;
      assistantPersonality?: AssistantPersonality;
      assistantResponseStyle?: AssistantResponseStyle;
      assistantLanguage?: AssistantLanguage;
      timeFormat?: TimeFormat;
      dateFormat?: DateFormat;
      weekStartsOn?: WeekStart;
    },
  ) {
    return this.prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        aiName: true,
        timeZone: true,
        timeZoneConfigured: true,
        assistantPersonality: true,
        assistantResponseStyle: true,
        assistantLanguage: true,
        timeFormat: true,
        dateFormat: true,
        weekStartsOn: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  findAssistantContext(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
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
  }

  async findTimeZone(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { timeZone: true },
    });
    return user?.timeZone ?? null;
  }

  configureTimeZoneIfUnset(id: string, timeZone: string) {
    return this.prisma.user.updateMany({
      where: { id, timeZoneConfigured: false },
      data: { timeZone, timeZoneConfigured: true },
    });
  }
}
