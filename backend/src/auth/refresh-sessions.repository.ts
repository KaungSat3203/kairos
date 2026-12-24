import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class RefreshSessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }) {
    return this.prisma.refreshSession.create({ data });
  }

  findById(id: string) {
    return this.prisma.refreshSession.findUnique({
      where: { id },
      include: { user: { select: { id: true, email: true } } },
    });
  }

  rotate(
    id: string,
    currentTokenHash: string,
    tokenHash: string,
    expiresAt: Date,
  ) {
    return this.prisma.refreshSession.updateMany({
      where: {
        id,
        tokenHash: currentTokenHash,
        expiresAt: { gt: new Date() },
      },
      data: { tokenHash, expiresAt },
    });
  }

  revoke(id: string, tokenHash: string) {
    return this.prisma.refreshSession.deleteMany({
      where: { id, tokenHash },
    });
  }
}
