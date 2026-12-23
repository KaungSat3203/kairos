
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Socket, type SocketConnectOpts } from 'node:net';
import { validateDatabaseUrl } from './database-config.js';
import { PrismaClient } from '../generated/prisma/client.js';

// This runtime cannot route IPv6, so PostgreSQL must select Neon's IPv4 records.
class IPv4Socket extends Socket {
  override connect(
    options: SocketConnectOpts,
    connectionListener?: () => void,
  ): this;
  override connect(
    port: number,
    host: string,
    connectionListener?: () => void,
  ): this;
  override connect(port: number, connectionListener?: () => void): this;
  override connect(path: string, connectionListener?: () => void): this;
  override connect(
    portOrOptions: number | string | SocketConnectOpts,
    hostOrListener?: string | (() => void),
    connectionListener?: () => void,
  ): this {
    if (typeof portOrOptions === 'string') {
      return super.connect(
        portOrOptions,
        typeof hostOrListener === 'function'
          ? hostOrListener
          : connectionListener,
      );
    }

    if (typeof portOrOptions === 'number') {
      return super.connect(
        {
          port: portOrOptions,
          host:
            typeof hostOrListener === 'string' ? hostOrListener : undefined,
          family: 4,
        },
        typeof hostOrListener === 'function'
          ? hostOrListener
          : connectionListener,
      );
    }

    const listener =
      typeof hostOrListener === 'function'
        ? hostOrListener
        : connectionListener;

    if ('path' in portOrOptions) {
      return super.connect(portOrOptions, listener);
    }

    return super.connect({ ...portOrOptions, family: 4 }, listener);
  }
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const adapter = new PrismaPg({
      connectionString: validateDatabaseUrl(process.env.DATABASE_URL),
      stream: () => new IPv4Socket(),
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
