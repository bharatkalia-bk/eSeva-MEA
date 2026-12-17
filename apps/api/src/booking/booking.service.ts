import { Injectable } from '@nestjs/common';
import {
  addDays,
  generateSlots,
  isLimited,
  localDate,
  localTime,
  zoneName,
  type AppointmentInfo,
  type Availability,
  type AvailabilityDay,
} from '@eseva/shared';
import { config } from '../config.js';
import { AuditService } from '../common/audit.service.js';
import { AppError, badRequest, conflict, notFound, type ClientInfo } from '../common/http.js';
import { WorkflowService } from '../applications/workflow.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma.service.js';
import { ReceiptService } from '../receipts/receipt.service.js';

type Tx = Prisma.TransactionClient;
const HOUR = 3_600_000;

/** "Mon, 21 Dec 2026, 09:30 – 10:00 EST" in Mission time. */
export function slotLabel(start: Date, end: Date, tz: string) {
  const day = start.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: tz });
  return `${day}, ${localTime(start, tz)} – ${localTime(end, tz)} ${zoneName(start, tz)}`;
}

/** Why an appointment can no longer be changed, or null [BR-F5-02/03]. */
export function changeBlocked(a: { slotStart: Date; rescheduleCount: number; status: string }, now = new Date()) {
  if (a.status !== 'BOOKED') return 'This appointment is no longer active.';
  if (a.slotStart.getTime() - now.getTime() < config.appointmentChangeCutoffHours * HOUR)
    return `Appointments can only be changed up to ${config.appointmentChangeCutoffHours} hours before the time.`;
  return null;
}

export function appointmentInfo(
  a: { id: string; applicationId: string; slotStart: Date; slotEnd: Date; status: 'BOOKED' | 'CANCELLED' | 'RESCHEDULED'; rescheduleCount: number; receipts?: { id: string; status: string }[] },
  app: { applicationNo: string; service: { name: string }; mission: { name: string; address: string; timezone: string } },
): AppointmentInfo {
  const tz = app.mission.timezone;
  return {
    id: a.id,
    applicationId: a.applicationId,
    applicationNo: app.applicationNo,
    service: app.service.name,
    mission: { name: app.mission.name, address: app.mission.address, timezone: tz },
    start: a.slotStart.toISOString(),
    end: a.slotEnd.toISOString(),
    label: slotLabel(a.slotStart, a.slotEnd, tz),
    status: a.status,
    rescheduleCount: a.rescheduleCount,
    changeBlocked: changeBlocked(a),
    reschedulesLeft: Math.max(0, config.maxReschedules - a.rescheduleCount),
    receiptId: a.receipts?.find((r) => r.status === 'VALID')?.id ?? null,
  };
}

/**
 * Appointment booking (PRD §7.12, F5). Seats are counted per slot in SlotCounter; a seat is taken with one
 * conditional UPDATE (… WHERE booked < capacity), which Postgres serialises per row, so the last seat can only be
 * taken once even under simultaneous requests [BR-A9-04].
 */
@Injectable()
export class BookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflow: WorkflowService,
    private readonly receipts: ReceiptService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  private async missionSlots(missionId: string, from: string, to: string) {
    const m = await this.prisma.mission.findUnique({ where: { id: missionId }, include: { slotTemplates: true, slotBlocks: true } });
    if (!m || !m.active) throw notFound('Mission not found.');
    const { slots, closed } = generateSlots({
      from,
      to,
      timeZone: m.timezone,
      workingDays: m.workingDays,
      templates: m.slotTemplates,
      blocks: m.slotBlocks.map((b) => ({ date: b.date.toISOString().slice(0, 10), startTime: b.startTime, endTime: b.endTime, reason: b.reason })),
      earliest: new Date(Date.now() + config.bookingLeadHours * HOUR),
    });
    return { m, slots, closed };
  }

  /** Booking window in Mission local dates: today … today + window [BR-A9-02]. */
  private window(tz: string) {
    const today = localDate(new Date(), tz);
    return { from: today, to: addDays(today, config.bookingWindowDays) };
  }

  /** Public: days and slots with seats left, in Mission local time (PRD §7.12). */
  async availability(missionId: string): Promise<Availability> {
    const mission = await this.prisma.mission.findUnique({ where: { id: missionId } });
    if (!mission) throw notFound('Mission not found.');
    const { from, to } = this.window(mission.timezone);
    const { m, slots, closed } = await this.missionSlots(missionId, from, to);
    const counters = await this.prisma.slotCounter.findMany({ where: { missionId, slotStart: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${addDays(to, 1)}T23:59:59Z`) } } });
    const booked = new Map(counters.map((c) => [c.slotStart.getTime(), c.booked]));
    const days: AvailabilityDay[] = [];
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (closed[date]) {
        days.push({ date, state: 'closed', reason: closed[date], seatsLeft: 0, slots: [] });
        continue;
      }
      const daySlots = slots
        .filter((s) => s.date === date)
        .map((s) => {
          const left = Math.max(0, s.capacity - (booked.get(s.start.getTime()) ?? 0));
          return { start: s.start.toISOString(), end: s.end.toISOString(), label: `${s.startLocal} – ${s.endLocal}`, seatsLeft: left, capacity: s.capacity };
        });
      const left = daySlots.reduce((n, s) => n + s.seatsLeft, 0);
      const cap = daySlots.reduce((n, s) => n + s.capacity, 0);
      const state = daySlots.length === 0 ? 'past' : left === 0 ? 'full' : isLimited(left, cap) ? 'limited' : 'available';
      days.push({ date, state, seatsLeft: left, slots: daySlots });
    }
    return { mission: { id: m.id, name: m.name, address: m.address, timezone: m.timezone, zone: zoneName(new Date(), m.timezone) }, from, to, days };
  }

  private async ownedApp(userId: string, id: string) {
    const app = await this.prisma.application
      .findFirst({
        where: { id, applicantId: userId, deletedAt: null },
        include: {
          service: true,
          mission: true,
          applicant: { include: { applicantProfile: true } },
          appointments: { where: { status: 'BOOKED' }, include: { receipts: true } },
        },
      })
      .catch(() => null);
    if (!app) throw notFound('Application not found.');
    return app;
  }

  /** Checks the requested time is a real, open slot in the window and returns its end and capacity. */
  private async validSlot(missionId: string, tz: string, startIso: string) {
    const start = new Date(startIso);
    if (Number.isNaN(start.getTime())) throw badRequest('Choose a time slot.', { slotStart: 'Choose a time slot.' });
    const { from, to } = this.window(tz);
    const date = localDate(start, tz);
    if (date < from || date > to) throw badRequest('This date is outside the booking window.', { slotStart: 'Choose a date in the calendar.' });
    const { slots } = await this.missionSlots(missionId, date, date);
    const slot = slots.find((s) => s.start.getTime() === start.getTime());
    if (!slot) throw badRequest('This time slot is not available. Please choose another.', { slotStart: 'Choose an available time slot.' });
    return slot;
  }

  /** Takes one seat or fails with SLOT_FULL [BR-A9-04]. */
  private async takeSeat(tx: Tx, missionId: string, start: Date, capacity: number) {
    await tx.slotCounter.createMany({ data: [{ missionId, slotStart: start, booked: 0, capacity }], skipDuplicates: true });
    const taken = await tx.slotCounter.updateMany({ where: { missionId, slotStart: start, booked: { lt: capacity } }, data: { booked: { increment: 1 } } });
    if (taken.count !== 1) throw new AppError(409, 'Sorry, this slot was just booked. Please choose another.', { code: 'SLOT_FULL' });
  }

  private async freeSeat(tx: Tx, missionId: string, start: Date) {
    await tx.slotCounter.updateMany({ where: { missionId, slotStart: start, booked: { gt: 0 } }, data: { booked: { decrement: 1 } } });
  }

  async current(userId: string, id: string): Promise<AppointmentInfo | null> {
    const app = await this.ownedApp(userId, id);
    const a = app.appointments[0];
    return a ? appointmentInfo(a, app) : null;
  }

  /** All the applicant's appointments, upcoming first (Appointments page). */
  async mine(userId: string) {
    const rows = await this.prisma.appointment.findMany({
      where: { application: { applicantId: userId, deletedAt: null } },
      include: { receipts: true, application: { include: { service: true, mission: true } } },
      orderBy: { slotStart: 'desc' },
    });
    const items = rows.map((a) => appointmentInfo(a, a.application));
    const now = Date.now();
    return {
      upcoming: items.filter((a) => a.status === 'BOOKED' && new Date(a.end).getTime() > now).sort((a, b) => a.start.localeCompare(b.start)),
      past: items.filter((a) => !(a.status === 'BOOKED' && new Date(a.end).getTime() > now)),
    };
  }

  /** Book (PRD §7.12): only when Approved and nothing is booked [BR-A9-01, BR-A9-05]. */
  async book(userId: string, id: string, startIso: string, client: ClientInfo) {
    const app = await this.ownedApp(userId, id);
    if (app.status !== 'APPROVED' || app.appointments.length)
      throw conflict(app.status === 'APPOINTMENT_BOOKED' ? 'An appointment is already booked. Reschedule it instead.' : 'Appointments can be booked only after the Mission approves the application.', {
        code: 'INVALID_TRANSITION',
      });
    const slot = await this.validSlot(app.missionId, app.mission.timezone, startIso);
    const appt = await this.prisma.$transaction(async (tx) => {
      await this.takeSeat(tx, app.missionId, slot.start, slot.capacity);
      const created = await tx.appointment.create({ data: { applicationId: id, missionId: app.missionId, slotStart: slot.start, slotEnd: slot.end } });
      await this.workflow.transition(tx, id, 'BOOK', { userId, role: 'APPLICANT' }, { client });
      return created;
    });
    const { pdf, receipt } = await this.receipts.issue(id, 'APPOINTMENT', appt.id);
    await this.audit.record({ action: 'APPOINTMENT_BOOKED', entity: 'Appointment', entityId: appt.id, userId, role: 'APPLICANT', missionId: app.missionId, newValue: { slotStart: slot.start.toISOString() }, client });
    await this.notify(app, 'booked', appt, pdf, receipt.qrToken);
    return appointmentInfo({ ...appt, receipts: [receipt] }, app);
  }

  /** Reschedule: until the cut-off, at most MAX_RESCHEDULES times; old receipt becomes "Not valid" [BR-F5-02/03/04, BR-A9-09]. */
  async reschedule(userId: string, id: string, startIso: string, client: ClientInfo) {
    const app = await this.ownedApp(userId, id);
    const old = app.appointments[0];
    if (!old || app.status !== 'APPOINTMENT_BOOKED') throw conflict('There is no booked appointment to reschedule.', { code: 'NO_APPOINTMENT' });
    const blocked = changeBlocked(old);
    if (blocked) throw conflict(blocked, { code: 'CHANGE_CLOSED' });
    if (old.rescheduleCount >= config.maxReschedules)
      throw conflict(`You have already rescheduled ${config.maxReschedules} times. Cancel and book again, or contact the Mission.`, { code: 'RESCHEDULE_LIMIT' });
    const slot = await this.validSlot(app.missionId, app.mission.timezone, startIso);
    if (slot.start.getTime() === old.slotStart.getTime()) throw badRequest('Choose a different time from your current appointment.', { slotStart: 'Choose a different time.' });

    const appt = await this.prisma.$transaction(async (tx) => {
      // Guard: only one change wins if two arrive at once
      const moved = await tx.appointment.updateMany({ where: { id: old.id, status: 'BOOKED' }, data: { status: 'RESCHEDULED' } });
      if (moved.count !== 1) throw conflict('This appointment was just changed. Please reload the page.', { code: 'STALE' });
      await this.takeSeat(tx, app.missionId, slot.start, slot.capacity);
      await this.freeSeat(tx, app.missionId, old.slotStart);
      await tx.receipt.updateMany({ where: { appointmentId: old.id, status: 'VALID' }, data: { status: 'SUPERSEDED' } });
      return tx.appointment.create({ data: { applicationId: id, missionId: app.missionId, slotStart: slot.start, slotEnd: slot.end, rescheduleCount: old.rescheduleCount + 1 } });
    });
    const { pdf, receipt } = await this.receipts.issue(id, 'APPOINTMENT', appt.id);
    await this.audit.record({
      action: 'APPOINTMENT_RESCHEDULED',
      entity: 'Appointment',
      entityId: appt.id,
      userId,
      role: 'APPLICANT',
      missionId: app.missionId,
      oldValue: { slotStart: old.slotStart.toISOString() },
      newValue: { slotStart: slot.start.toISOString() },
      client,
    });
    await this.notify(app, 'rescheduled', appt, pdf, receipt.qrToken);
    return appointmentInfo({ ...appt, receipts: [receipt] }, app);
  }

  /** Cancel: frees the seat at once, receipt becomes "Not valid", application is Approved again [BR-F5-04]. */
  async cancel(userId: string, id: string, client: ClientInfo) {
    const app = await this.ownedApp(userId, id);
    const old = app.appointments[0];
    if (!old || app.status !== 'APPOINTMENT_BOOKED') throw conflict('There is no booked appointment to cancel.', { code: 'NO_APPOINTMENT' });
    const blocked = changeBlocked(old);
    if (blocked) throw conflict(blocked, { code: 'CHANGE_CLOSED' });
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.appointment.updateMany({ where: { id: old.id, status: 'BOOKED' }, data: { status: 'CANCELLED' } });
      if (done.count !== 1) throw conflict('This appointment was just changed. Please reload the page.', { code: 'STALE' });
      await this.freeSeat(tx, app.missionId, old.slotStart);
      await tx.receipt.updateMany({ where: { appointmentId: old.id, status: 'VALID' }, data: { status: 'CANCELLED' } });
      await this.workflow.transition(tx, id, 'CANCEL_BOOKING', { userId, role: 'APPLICANT' }, { client });
    });
    await this.audit.record({ action: 'APPOINTMENT_CANCELLED', entity: 'Appointment', entityId: old.id, userId, role: 'APPLICANT', missionId: app.missionId, client });
    await this.notify(app, 'cancelled', old, null, null);
    return { cancelled: true, status: 'APPROVED' as const };
  }

  private async notify(
    app: Awaited<ReturnType<BookingService['ownedApp']>>,
    what: 'booked' | 'rescheduled' | 'cancelled',
    appt: { slotStart: Date; slotEnd: Date },
    pdf: Buffer | null,
    qrToken: string | null,
  ) {
    const label = slotLabel(appt.slotStart, appt.slotEnd, app.mission.timezone);
    const verifyUrl = qrToken ? `${config.appBaseUrl}/verify/${qrToken}` : '';
    const vars = {
      applicationNo: app.applicationNo,
      service: app.service.name,
      mission: app.mission.name,
      status: what,
      when: what === 'booked' ? label : what === 'rescheduled' ? `New time: ${label} (Mission time). The new receipt is attached.\n\n` : `Cancelled appointment: ${label}. You can book a new one on eSeva.`,
      verifyUrl: what === 'rescheduled' ? `Check the new receipt online: ${verifyUrl}` : verifyUrl,
    };
    const attachments = pdf ? [{ filename: `Appointment-${app.applicationNo.replace(/\//g, '-')}.pdf`, content: pdf, contentType: 'application/pdf' }] : undefined;
    const name = app.applicant.applicantProfile?.firstName ?? '';
    if (what === 'booked') await this.mail.send('APPOINTMENT_BOOKED_APPLICANT', app.applicant.email, { ...vars, name }, { applicationId: app.id, attachments });
    else await this.mail.send('APPOINTMENT_CHANGED_APPLICANT', app.applicant.email, { ...vars, name }, { applicationId: app.id, attachments });
    if (app.assignedOfficerId) {
      const o = await this.prisma.officerProfile.findUnique({ where: { userId: app.assignedOfficerId }, include: { user: true } });
      if (o)
        await this.mail.send(what === 'booked' ? 'APPOINTMENT_BOOKED_OFFICER' : 'APPOINTMENT_CHANGED_OFFICER', o.user.email, { ...vars, name: o.fullName.split(' ')[0] }, { applicationId: app.id });
    }
  }
}
