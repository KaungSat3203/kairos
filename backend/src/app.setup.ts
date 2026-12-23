import {
  ConsoleLogger,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { HttpLoggingInterceptor } from './http-logging.interceptor.js';
import { PrismaExceptionFilter } from './prisma/prisma-exception.filter.js';

export const appLogger = new ConsoleLogger({
  json: true,
  flattenParams: true,
  redact: ['authorization', 'password', 'secret', 'token'],
});

export function configureApp(app: INestApplication): void {
  app.useLogger(appLogger);
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
    }),
  );
  app.useGlobalFilters(new PrismaExceptionFilter(app.getHttpAdapter()));
  app.useGlobalInterceptors(new HttpLoggingInterceptor());
}
