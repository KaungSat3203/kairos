import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';
import { LoginDto } from './dto/login.dto.js';
import { UsersRepository } from './users.repository.js';
import { JwtService } from './jwt.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { RefreshSessionsRepository } from './refresh-sessions.repository.js';
import { assertTimeZone } from '../events/time-zone.js';

const DEFAULT_REFRESH_EXPIRES_IN_DAYS = 90;
@Injectable()
export class AuthService {
  private readonly refreshExpiresInDays: number;

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
    private readonly refreshSessionsRepository: RefreshSessionsRepository,
  ) {
    const expiresInDays = Number(
      process.env.AUTH_REFRESH_EXPIRES_IN_DAYS ??
        DEFAULT_REFRESH_EXPIRES_IN_DAYS,
    );
    if (!Number.isSafeInteger(expiresInDays) || expiresInDays < 1) {
      throw new Error(
        'AUTH_REFRESH_EXPIRES_IN_DAYS must be a positive integer',
      );
    }
    this.refreshExpiresInDays = expiresInDays;
  }

  async register(data: RegisterDto) {
    const email = data.email.trim().toLowerCase();
    const name = data.name.trim();
    if (data.timeZone !== undefined) assertTimeZone(data.timeZone);
    const passwordHash = await this.passwordService.hash(data.password);

    try {
      return await this.usersRepository.create({
        email,
        passwordHash,
        name,
        ...(data.timeZone === undefined
          ? {}
          : { timeZone: data.timeZone, timeZoneConfigured: true }),
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async login(data: LoginDto) {
    const email = data.email.trim().toLowerCase();
    let user = await this.usersRepository.findByEmail(email);

    if (
      !user ||
      !user.passwordHash ||
      !(await this.passwordService.verify(data.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.timeZoneConfigured && data.timeZone !== undefined) {
      assertTimeZone(data.timeZone);
      const configured = await this.usersRepository.configureTimeZoneIfUnset(
        user.id,
        data.timeZone,
      );
      if (configured.count === 1) {
        user = {
          ...user,
          timeZone: data.timeZone,
          timeZoneConfigured: true,
        };
      } else {
        const latestUser = await this.usersRepository.findByEmail(email);
        if (!latestUser) {
          throw new UnauthorizedException('Invalid email or password');
        }
        user = latestUser;
      }
    }

    const accessToken = await this.jwtService.sign({
      sub: user.id,
      email: user.email,
    });
    const refresh = await this.createRefreshSession(user.id);

    return {
      accessToken,
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        aiName: user.aiName,
        timeZone: user.timeZone,
        timeZoneConfigured: user.timeZoneConfigured,
        assistantPersonality: user.assistantPersonality,
        assistantResponseStyle: user.assistantResponseStyle,
        assistantLanguage: user.assistantLanguage,
        timeFormat: user.timeFormat,
        dateFormat: user.dateFormat,
        weekStartsOn: user.weekStartsOn,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    };
  }

  async loginWithGoogle(identity: {
    subject: string;
    email: string;
    emailVerified: boolean;
    name: string | null;
  }) {
    if (
      identity.emailVerified !== true ||
      !identity.subject.trim() ||
      identity.subject.length > 255 ||
      identity.email.trim().length > 320 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email.trim())
    ) {
      throw new UnauthorizedException('Invalid Google identity');
    }

    const email = identity.email.trim().toLowerCase();
    const fallbackName = email.slice(0, email.indexOf('@')).slice(0, 100);
    const candidateName = identity.name?.trim();
    const name =
      candidateName && candidateName.length <= 100
        ? candidateName
        : fallbackName;
    let user = await this.usersRepository.findGoogleIdentity(identity.subject);

    if (!user) {
      const existingUser = await this.usersRepository.findByEmail(email);
      if (existingUser) {
        user = await this.linkGoogleIdentity(existingUser.id, identity.subject);
      } else {
        try {
          user = await this.usersRepository.createGoogleAccount({
            email,
            name,
            subject: identity.subject,
          });
        } catch (error) {
          if (!this.isUniqueConstraintViolation(error)) throw error;
          user = await this.resolveGoogleIdentityRace(
            email,
            identity.subject,
          );
        }
      }
    }

    const refresh = await this.createRefreshSession(user.id);
    return {
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt,
      user,
    };
  }

  async findCurrentUser(userId: string) {
    const user = await this.usersRepository.findSafeById(userId);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async refresh(refreshToken: string) {
    const parsedToken = this.parseRefreshToken(refreshToken);
    if (!parsedToken)
      throw new UnauthorizedException('Invalid refresh session');

    const session = await this.refreshSessionsRepository.findById(
      parsedToken.id,
    );
    if (!session || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh session');
    }

    const currentHash = this.hashRefreshToken(parsedToken.secret);
    const storedHash = Buffer.from(session.tokenHash, 'hex');
    const suppliedHash = Buffer.from(currentHash, 'hex');
    if (
      storedHash.length !== suppliedHash.length ||
      !timingSafeEqual(storedHash, suppliedHash)
    ) {
      throw new UnauthorizedException('Invalid or expired refresh session');
    }

    const nextSecret = randomBytes(32).toString('base64url');
    const expiresAt = this.refreshExpiry();
    const rotated = await this.refreshSessionsRepository.rotate(
      session.id,
      currentHash,
      this.hashRefreshToken(nextSecret),
      expiresAt,
    );
    if (rotated.count !== 1) {
      throw new UnauthorizedException('Invalid or expired refresh session');
    }

    return {
      accessToken: await this.jwtService.sign({
        sub: session.user.id,
        email: session.user.email,
      }),
      refreshToken: `${session.id}.${nextSecret}`,
      refreshTokenExpiresAt: expiresAt,
    };
  }

  async logout(refreshToken?: string) {
    const parsedToken = refreshToken
      ? this.parseRefreshToken(refreshToken)
      : null;
    if (!parsedToken) return;

    await this.refreshSessionsRepository.revoke(
      parsedToken.id,
      this.hashRefreshToken(parsedToken.secret),
    );
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    if (
      data.name === undefined &&
      data.timeZone === undefined &&
      data.aiName === undefined &&
      data.assistantPersonality === undefined &&
      data.assistantResponseStyle === undefined &&
      data.assistantLanguage === undefined &&
      data.timeFormat === undefined &&
      data.dateFormat === undefined &&
      data.weekStartsOn === undefined
    ) {
      throw new BadRequestException(
        'Provide a name, time zone, or assistant name',
      );
    }

    if (data.timeZone !== undefined) {
      assertTimeZone(data.timeZone);
    }

    const aiName = data.aiName?.trim();
    if (aiName !== undefined && (aiName.length < 2 || aiName.length > 30)) {
      throw new BadRequestException(
        'AI assistant name must be between 2 and 30 characters',
      );
    }

    try {
      return await this.usersRepository.updateProfile(userId, {
        ...(data.name === undefined ? {} : { name: data.name.trim() }),
        ...(data.timeZone === undefined
          ? {}
          : { timeZone: data.timeZone, timeZoneConfigured: true }),
        ...(aiName === undefined ? {} : { aiName }),
        ...(data.assistantPersonality === undefined
          ? {}
          : { assistantPersonality: data.assistantPersonality }),
        ...(data.assistantResponseStyle === undefined
          ? {}
          : { assistantResponseStyle: data.assistantResponseStyle }),
        ...(data.assistantLanguage === undefined
          ? {}
          : { assistantLanguage: data.assistantLanguage }),
        ...(data.timeFormat === undefined
          ? {}
          : { timeFormat: data.timeFormat }),
        ...(data.dateFormat === undefined
          ? {}
          : { dateFormat: data.dateFormat }),
        ...(data.weekStartsOn === undefined
          ? {}
          : { weekStartsOn: data.weekStartsOn }),
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('User not found');
      }
      throw error;
    }
  }

  private async createRefreshSession(userId: string) {
    const id = randomUUID();
    const secret = randomBytes(32).toString('base64url');
    const expiresAt = this.refreshExpiry();
    await this.refreshSessionsRepository.create({
      id,
      userId,
      tokenHash: this.hashRefreshToken(secret),
      expiresAt,
    });
    return { token: `${id}.${secret}`, expiresAt };
  }

  private async linkGoogleIdentity(userId: string, subject: string) {
    try {
      return await this.usersRepository.linkGoogleIdentity(userId, subject);
    } catch (error) {
      if (!this.isUniqueConstraintViolation(error)) throw error;
      const linkedUser = await this.usersRepository.findGoogleIdentity(subject);
      if (linkedUser) return linkedUser;
      throw new ConflictException(
        'This account is already linked to a different Google account',
      );
    }
  }

  private async resolveGoogleIdentityRace(email: string, subject: string) {
    const linkedUser = await this.usersRepository.findGoogleIdentity(subject);
    if (linkedUser) return linkedUser;

    const matchingUser = await this.usersRepository.findByEmail(email);
    if (matchingUser) {
      return this.linkGoogleIdentity(matchingUser.id, subject);
    }

    throw new ConflictException('Google account could not be linked');
  }

  private isUniqueConstraintViolation(error: unknown) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }

  private refreshExpiry() {
    return new Date(
      Date.now() + this.refreshExpiresInDays * 24 * 60 * 60 * 1000,
    );
  }

  private hashRefreshToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private parseRefreshToken(token: string) {
    const [id, secret, ...unexpected] = token.split('.');
    if (
      !id ||
      !secret ||
      unexpected.length > 0 ||
      !/^[0-9a-f-]{36}$/i.test(id) ||
      !/^[A-Za-z0-9_-]{43}$/.test(secret)
    ) {
      return null;
    }
    return { id, secret };
  }
}
