import {
  Catch,
  Logger,
  ServiceUnavailableException,
  type ArgumentsHost,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '../generated/prisma/client.js';

const TEMPORARY_DATABASE_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'P1001',
  'P1002',
  'P1008',
  'P2024',
]);

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  override catch(
    exception: Prisma.PrismaClientKnownRequestError,
    host: ArgumentsHost,
  ): void {
    if (TEMPORARY_DATABASE_ERROR_CODES.has(exception.code)) {
      this.logger.warn('Database temporarily unavailable', {
        event: 'database_unavailable',
        prismaCode: exception.code,
      });
      super.catch(
        new ServiceUnavailableException('Database temporarily unavailable'),
        host,
      );
      return;
    }

    super.catch(exception, host);
  }
}
