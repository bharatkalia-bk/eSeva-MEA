import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service.js';
import type { ClientInfo } from './http.js';

type AuditEntry = {
  action: string;
  entity: string;
  entityId?: string | null;
  userId?: string | null;
  role?: string | null;
  missionId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
  client?: ClientInfo;
};

/** Insert-only audit trail [S4, BR-S4-01]. Failures are logged but never break the user's action. */
@Injectable()
export class AuditService {
  private readonly log = new Logger('Audit');
  constructor(private readonly prisma: PrismaService) {}

  async record(e: AuditEntry) {
    try {
      await this.prisma.auditLog.create({
        data: {
          action: e.action,
          entity: e.entity,
          entityId: e.entityId ?? null,
          userId: e.userId ?? null,
          role: e.role ?? null,
          missionId: e.missionId ?? null,
          oldValue: (e.oldValue ?? undefined) as never,
          newValue: (e.newValue ?? undefined) as never,
          ip: e.client?.ip ?? null,
          userAgent: e.client?.userAgent ?? null,
        },
      });
    } catch (err) {
      this.log.error(`Could not write audit entry ${e.action}: ${(err as Error).message}`);
    }
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
