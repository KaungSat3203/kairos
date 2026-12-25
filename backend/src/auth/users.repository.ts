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

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: {
    email: string;
    passwordHash: string;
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
