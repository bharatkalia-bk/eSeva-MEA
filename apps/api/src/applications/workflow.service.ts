import { Global, Injectable, Module } from '@nestjs/common';
import { formatApplicationNo, nextStatus, STATUS_LABEL, type ApplicationStatus, type WorkflowAction } from '@eseva/shared';
import { conflict, type ClientInfo } from '../common/http.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';

type Tx = Prisma.TransactionClient;
export type Actor = { userId: string | null; role: 'APPLICANT' | 'OFFICER' | 'SYSTEM' };

/**
 * ApplicationWorkflowService (PRD §6.2): the only place that changes an application's status.
 * Refuses any transition not in the table with HTTP 409 and writes a StatusHistory row for each change.
 */
@Injectable()
export class WorkflowService {
  constructor(private readonly prisma: PrismaService) {}

  async transition(
    tx: Tx,
    applicationId: string,
    action: WorkflowAction,
    actor: Actor,
    extra: { publicRemarks?: string | null; internalRemarks?: string | null; client?: ClientInfo; data?: Prisma.ApplicationUncheckedUpdateInput } = {},
  ) {
    const app = await tx.application.findUniqueOrThrow({ where: { id: applicationId } });
    const to = nextStatus(app.status as ApplicationStatus, action);
    if (!to) {
      throw conflict(`This application is “${STATUS_LABEL[app.status as ApplicationStatus]}”, so it cannot be ${ACTION_TEXT[action]} now.`, { code: 'INVALID_TRANSITION' });
    }
    // Guard against two requests changing the same application at once
    const updated = await tx.application.updateMany({ where: { id: app.id, status: app.status }, data: { ...(extra.data as object), status: to } });
    if (updated.count !== 1) throw conflict('This application was changed by someone else. Refresh the page and try again.', { code: 'STALE' });
    await tx.statusHistory.create({
      data: {
        applicationId: app.id,
        fromStatus: app.status,
        toStatus: to,
        actorUserId: actor.userId,
        actorRole: actor.role,
        publicRemarks: extra.publicRemarks ?? null,
        internalRemarks: extra.internalRemarks ?? null,
        ip: extra.client?.ip ?? null,
      },
    });
    return { from: app.status as ApplicationStatus, to };
  }

  /**
   * Allocates the next application number for Mission + service + year [BR-A4-07].
   * The counter row is incremented atomically; numbers are never reused.
   */
  async nextApplicationNo(tx: Tx, missionCode: string, serviceCode: string, year = new Date().getFullYear()) {
    const key = { missionCode, serviceCode, year };
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const row = await tx.applicationCounter.upsert({
          where: { missionCode_serviceCode_year: key },
          create: { ...key, lastNumber: 1 },
          update: { lastNumber: { increment: 1 } },
        });
        return formatApplicationNo(missionCode, serviceCode, year, row.lastNumber);
      } catch (e) {
        // Two first-ever drafts at once: the loser retries as an update
        if (attempt === 2 || !String((e as Error).message).includes('Unique')) throw e;
      }
    }
    throw new Error('unreachable');
  }
}

const ACTION_TEXT: Record<WorkflowAction, string> = {
  SUBMIT: 'submitted',
  AUTO_ASSIGN: 'assigned',
  OPEN: 'opened for scrutiny',
  APPROVE: 'approved',
  REJECT: 'rejected',
  RAISE_OBJECTION: 'returned with an objection',
  RESUBMIT: 'resubmitted',
  BOOK: 'booked',
  CANCEL_BOOKING: 'cancelled',
};

@Global()
@Module({ providers: [WorkflowService], exports: [WorkflowService] })
export class WorkflowModule {}
