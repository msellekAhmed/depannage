import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../auth/auth-user';
import { PrismaService, Tx } from '../prisma/prisma.service';

/** Journal d'audit des opérations sensibles et interventions administratives (ADM-003, §24). */
@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  async log(
    actor: AuthUser | null,
    action: string,
    entityType: string,
    entityId: string | null,
    data: { before?: unknown; after?: unknown; ip?: string } = {},
    tx?: Tx,
  ) {
    const db = tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        actorId: actor?.id ?? null,
        actorRoles: actor?.roles ?? ['SYSTEM'],
        action,
        entityType,
        entityId,
        before: (data.before ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (data.after ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: data.ip,
      },
    });
  }
}
