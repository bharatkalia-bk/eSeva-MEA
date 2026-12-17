import { Controller, Get, Injectable, Module, UseGuards } from '@nestjs/common';
import {
  APPROVED_GROUP,
  DRAFT_RETENTION_DAYS,
  PASSPORT_WARNING_DAYS,
  UNDER_PROCESS,
  type ActionItem,
  type ApplicationStatus,
  type Dashboard,
  type Journey,
  type JourneyStep,
} from '@eseva/shared';
import { AuthModule } from '../auth/auth.controller.js';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/session.service.js';
import { PrismaService } from '../prisma.service.js';

/** Calendar dates (passport expiry, notice dates) */
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
/** Moments in time – the browser shows them as dates in the user's own time zone */
const at = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const OPEN: ApplicationStatus[] = ['SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY', 'OBJECTION_RAISED', 'RESUBMITTED', 'APPROVED', 'APPOINTMENT_BOOKED'];

/** Applicant dashboard data (PRD §7.7). Everything is computed from the applicant's own applications. */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<Dashboard> {
    const [apps, profile] = await Promise.all([
      this.prisma.application.findMany({
        where: { applicantId: userId, deletedAt: null },
        orderBy: { updatedAt: 'desc' },
        include: {
          service: true,
          mission: true,
          objections: { orderBy: { round: 'desc' }, take: 1 },
          appointments: { where: { status: 'BOOKED' }, orderBy: { slotStart: 'desc' }, take: 1 },
          statusHistory: { orderBy: { at: 'asc' } },
        },
      }),
      this.prisma.applicantProfile.findUnique({ where: { userId } }),
    ]);

    // Status cards [BR-A3-03, BR-A3-04]
    const count = (set: readonly ApplicationStatus[]) => apps.filter((a) => set.includes(a.status)).length;
    const summary = {
      total: apps.filter((a) => a.status !== 'SAVED').length,
      underProcess: count(UNDER_PROCESS),
      approved: count(APPROVED_GROUP),
      objected: count(['OBJECTION_RAISED']),
      rejected: count(['REJECTED']),
    };

    // Action required, most urgent first
    const items: ActionItem[] = [];
    for (const a of apps.filter((x) => x.status === 'OBJECTION_RAISED')) {
      items.push({ type: 'OBJECTION', applicationId: a.id, applicationNo: a.applicationNo, service: a.service.name, missionCity: a.mission.city, remark: a.objections[0]?.remarks ?? '' });
    }
    for (const a of apps.filter((x) => x.status === 'APPROVED')) {
      items.push({ type: 'BOOK_APPOINTMENT', applicationId: a.id, applicationNo: a.applicationNo, service: a.service.name, mission: a.mission.name, hours: a.mission.workingHours });
    }
    for (const a of apps.filter((x) => x.status === 'APPOINTMENT_BOOKED' && x.appointments[0] && x.appointments[0].slotStart > new Date())) {
      items.push({ type: 'APPOINTMENT_BOOKED', applicationId: a.id, applicationNo: a.applicationNo, service: a.service.name, mission: a.mission.name, slotStart: a.appointments[0].slotStart.toISOString(), timezone: a.mission.timezone });
    }
    for (const a of apps.filter((x) => x.status === 'SAVED')) {
      const age = Math.floor((Date.now() - a.updatedAt.getTime()) / 86_400_000);
      items.push({ type: 'SUBMIT_DRAFT', applicationId: a.id, applicationNo: a.applicationNo, service: a.service.name, mission: a.mission.name, daysLeft: Math.max(0, DRAFT_RETENTION_DAYS - age) });
    }
    if (profile?.passportExpiryDate) {
      const days = Math.ceil((profile.passportExpiryDate.getTime() - Date.now()) / 86_400_000);
      if (days < PASSPORT_WARNING_DAYS) items.push({ type: 'PASSPORT_EXPIRY', expiryDate: iso(profile.passportExpiryDate)!, expired: days < 0 });
    }

    // Journey: the most recent application needing action, else the most recently updated submitted one
    const needing = apps.find((a) => a.status === 'OBJECTION_RAISED') ?? apps.find((a) => a.status === 'APPROVED');
    const journeyApp = needing ?? apps.find((a) => a.status !== 'SAVED');
    const journey = journeyApp ? this.journey(journeyApp) : null;

    // Notices of a Mission where the user has open applications; otherwise portal-wide [F11]
    const openMission = apps.find((a) => OPEN.includes(a.status))?.mission ?? null;
    const now = new Date();
    const notices = await this.prisma.notice.findMany({
      where: { missionId: openMission?.id ?? null, startsAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      orderBy: { startsAt: 'desc' },
      take: 4,
    });

    const passportExpired = !!profile?.passportExpiryDate && profile.passportExpiryDate < now;
    return {
      summary,
      actionItems: items,
      journey,
      recent: apps.slice(0, 4).map((a) => ({
        id: a.id,
        applicationNo: a.applicationNo,
        service: a.service.name,
        submittedOn: at(a.submittedAt),
        updatedOn: at(a.updatedAt)!,
        status: a.status,
      })),
      notices: {
        mission: openMission ? { id: openMission.id, name: openMission.name } : null,
        notices: notices.map((n) => ({ id: n.id, title: n.title, body: n.body, important: n.important, date: iso(n.startsAt)! })),
      },
      canApply: !profile?.completedAt
        ? { ok: false, reason: 'Complete your profile before applying.' }
        : passportExpired
          ? { ok: false, reason: 'Your passport has expired. Update your passport details before applying.' }
          : { ok: true },
      needsAction: apps.filter((a) => a.status === 'OBJECTION_RAISED' || a.status === 'APPROVED').length,
    };
  }

  /**
   * Application journey (DESIGN_SPEC §4.2): Submitted → Assigned → Scrutiny → (Objection) → Approved/Rejected
   * → Appointment → Completed, built from the status history.
   */
  private journey(a: { applicationNo: string; status: ApplicationStatus; statusHistory: { toStatus: ApplicationStatus; at: Date }[] }): Journey {
    const first = (s: ApplicationStatus) => a.statusHistory.find((h) => h.toStatus === s)?.at;
    const last = (s: ApplicationStatus) => [...a.statusHistory].reverse().find((h) => h.toStatus === s)?.at;
    const hadObjection = !!first('OBJECTION_RAISED');
    const rejected = a.status === 'REJECTED';
    const reached = (s: ApplicationStatus) => !!first(s);

    const steps: JourneyStep[] = [];
    const push = (label: string, _status: ApplicationStatus | null, done: boolean, current = false, warning = false, date?: Date) =>
      steps.push({ label, state: warning ? 'warning' : current ? 'current' : done ? 'done' : 'pending', date: date ? at(date)! : undefined });

    push('Submitted', 'SUBMITTED', reached('SUBMITTED'), false, false, first('SUBMITTED'));
    push('Assigned', 'ASSIGNED', reached('ASSIGNED'), a.status === 'ASSIGNED', false, first('ASSIGNED'));
    push('Scrutiny', 'UNDER_SCRUTINY', reached('UNDER_SCRUTINY') && a.status !== 'UNDER_SCRUTINY', a.status === 'UNDER_SCRUTINY' || a.status === 'RESUBMITTED', false, last('UNDER_SCRUTINY'));
    if (hadObjection) push('Objection', 'OBJECTION_RAISED', a.status !== 'OBJECTION_RAISED', false, a.status === 'OBJECTION_RAISED', last('OBJECTION_RAISED'));
    if (rejected) push('Rejected', 'REJECTED', false, true, false, first('REJECTED'));
    else push('Approved', 'APPROVED', reached('APPROVED'), false, false, first('APPROVED'));
    push('Appointment', 'APPOINTMENT_BOOKED', false, a.status === 'APPOINTMENT_BOOKED', false, last('APPOINTMENT_BOOKED'));
    push('Completed', null, false);
    return { applicationNo: a.applicationNo, steps };
  }
}

@Controller('dashboard')
@UseGuards(AuthGuard)
@Roles('APPLICANT')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Everything the dashboard needs in one call */
  @Get()
  all(@CurrentUser() user: AuthUser) {
    return this.dashboard.get(user.userId);
  }

  @Get('summary')
  async summary(@CurrentUser() user: AuthUser) {
    return (await this.dashboard.get(user.userId)).summary;
  }

  @Get('action-items')
  async actionItems(@CurrentUser() user: AuthUser) {
    const d = await this.dashboard.get(user.userId);
    return { items: d.actionItems, journey: d.journey };
  }
}

@Module({ imports: [AuthModule], controllers: [DashboardController], providers: [DashboardService] })
export class DashboardModule {}
