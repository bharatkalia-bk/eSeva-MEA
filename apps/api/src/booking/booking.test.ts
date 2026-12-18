import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { Availability } from '@eseva/shared';
import type { PrismaService } from '../prisma.service.js';
import { applicantWithProfile, assignedOfficer, client, latestMail, startApp, submitCrb } from '../test-utils.js';

let app: INestApplication;
let prisma: PrismaService;
let missionId: string;

beforeAll(async () => {
  ({ app, prisma } = await startApp());
  missionId = (await prisma.mission.findFirstOrThrow({ where: { code: 'WAS' } })).id;
});
afterAll(() => app.close());

/** A new applicant with an approved CRB application. */
async function approved() {
  const applicant = await applicantWithProfile(app, prisma);
  const { id, applicationNo } = await submitCrb(applicant.web, prisma);
  const officer = await assignedOfficer(app, prisma, id);
  await officer.web.get(`/api/v1/officer/applications/${id}`);
  expect((await officer.web.post(`/api/v1/officer/applications/${id}/approve`, {})).status).toBe(200);
  return { applicant, officer, id, applicationNo };
}

async function availability() {
  const r = await client(app).get(`/api/v1/missions/${missionId}/availability`);
  expect(r.status).toBe(200);
  return r.body as Availability;
}

/** Open slots, skipping the first `skip` so tests spread over the calendar. */
async function openSlots(skip = 0) {
  return (await availability()).days.flatMap((d) => d.slots).filter((s) => s.seatsLeft > 0).slice(skip);
}

describe('availability (demo step 22)', () => {
  it('30-day window in Mission time: weekends and 25 Dec closed, 6 slots a day with seats left', async () => {
    const a = await availability();
    expect(a.mission.timezone).toBe('America/New_York');
    expect(a.days.length).toBe(31);
    const christmas = a.days.find((d) => d.date === '2026-12-25');
    if (christmas) expect(christmas).toMatchObject({ state: 'closed', reason: 'Christmas', slots: [] });
    for (const d of a.days) {
      const wd = new Date(`${d.date}T12:00:00Z`).getUTCDay();
      if (wd === 0 || wd === 6) expect(d.state).toBe('closed');
    }
    const open = a.days.find((d) => d.slots.length > 0)!;
    expect(open.slots.map((s) => s.label)).toEqual(['09:30 – 10:00', '10:00 – 10:30', '10:30 – 11:00', '11:00 – 11:30', '11:30 – 12:00', '12:00 – 12:30']);
    expect(open.slots[0].capacity).toBe(5);
    // Nothing inside the 24-hour notice period
    expect(a.days.flatMap((d) => d.slots).every((s) => new Date(s.start).getTime() > Date.now() + 23 * 3_600_000)).toBe(true);
  });
});

describe('booking (demo steps 23–24)', () => {
  let ctx: Awaited<ReturnType<typeof approved>>;
  let receiptToken: string;

  beforeAll(async () => {
    ctx = await approved();
  });

  it('refuses before approval, outside the window and for a non-slot time', async () => {
    const other = await applicantWithProfile(app, prisma);
    const { id } = await submitCrb(other.web, prisma);
    const slot = (await openSlots())[0];
    expect((await other.web.post(`/api/v1/applications/${id}/appointment`, { slotStart: slot.start })).status).toBe(409);
    expect((await ctx.applicant.web.post(`/api/v1/applications/${ctx.id}/appointment`, { slotStart: '2030-01-07T14:30:00.000Z' })).status).toBe(400);
    const odd = new Date(new Date(slot.start).getTime() + 7 * 60_000).toISOString();
    expect((await ctx.applicant.web.post(`/api/v1/applications/${ctx.id}/appointment`, { slotStart: odd })).status).toBe(400);
  });

  it('books a slot: Appointment booked, seat taken, receipt with QR, emails with PDF [BR-A9-07]', async () => {
    const slot = (await openSlots(3))[0];
    const before = slot.seatsLeft;
    const r = await ctx.applicant.web.post(`/api/v1/applications/${ctx.id}/appointment`, { slotStart: slot.start });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'BOOKED', start: slot.start, reschedulesLeft: 2, changeBlocked: null });
    expect(r.body.label).toMatch(/09:30|10:|11:|12:/);
    expect(r.body.label).toMatch(/E[SD]T$/);

    const after = (await availability()).days.flatMap((d) => d.slots).find((s) => s.start === slot.start)!;
    expect(after.seatsLeft).toBe(before - 1);

    const d = (await ctx.applicant.web.get(`/api/v1/applications/${ctx.id}`)).body;
    expect(d.status).toBe('APPOINTMENT_BOOKED');
    expect(d.appointment).toMatchObject({ start: slot.start, receiptId: expect.any(String) });
    expect(d.receipts.map((x: { type: string }) => x.type).sort()).toEqual(['ACKNOWLEDGEMENT', 'APPOINTMENT']);

    const mail = (await latestMail(prisma, ctx.applicant.email, 'APPOINTMENT_BOOKED_APPLICANT')).mail;
    expect(mail).toBeTruthy();
    expect((await latestMail(prisma, ctx.officer.email, 'APPOINTMENT_BOOKED_OFFICER')).mail).toBeTruthy();

    // Second booking for the same application is refused [BR-A9-05]
    expect((await ctx.applicant.web.post(`/api/v1/applications/${ctx.id}/appointment`, { slotStart: slot.start })).status).toBe(409);
    receiptToken = (await prisma.receipt.findFirstOrThrow({ where: { applicationId: ctx.id, type: 'APPOINTMENT' } })).qrToken;
  });

  it('24. QR verification is public and shows masked name, status, Mission', async () => {
    const v = await client(app).get(`/api/v1/verify/${receiptToken}`);
    expect(v.body).toMatchObject({ valid: true, type: 'Appointment Receipt', status: 'Appointment booked', mission: 'Embassy of India, Washington' });
    expect(v.body.applicant).toMatch(/\*/);
  });

  it('Receipts & Downloads: grouped list; first download is the original, then DUPLICATE [BR-A8-03]', async () => {
    const list = (await ctx.applicant.web.get('/api/v1/receipts')).body;
    const mine = list.find((g: { applicationId: string }) => g.applicationId === ctx.id);
    expect(mine.receipts).toHaveLength(2);
    const appt = mine.receipts.find((r: { type: string }) => r.type === 'APPOINTMENT');
    const first = await ctx.applicant.web.get(`/api/v1/receipts/${appt.id}/download`);
    expect(first.status).toBe(200);
    expect(first.headers['content-disposition']).not.toContain('duplicate');
    const second = await ctx.applicant.web.get(`/api/v1/receipts/${appt.id}/download`);
    expect(second.headers['content-disposition']).toContain('-duplicate.pdf');
    const audit = await prisma.auditLog.findMany({ where: { entityId: appt.id } });
    expect(audit.map((a) => a.action).sort()).toEqual(['RECEIPT_DOWNLOADED', 'RECEIPT_DUPLICATE_DOWNLOADED']);
    expect(Buffer.from(second.body).subarray(0, 5).toString()).toBe('%PDF-');
    // Someone else cannot download it
    const stranger = await applicantWithProfile(app, prisma);
    expect((await stranger.web.get(`/api/v1/receipts/${appt.id}/download`)).status).toBe(404);
  });

  it('reschedule: new slot and receipt, old seat freed, old QR not valid; max 2 [BR-F5-03/04, BR-A9-09]', async () => {
    const oldStart = (await ctx.applicant.web.get(`/api/v1/applications/${ctx.id}/appointment`)).body.start as string;
    const seatsOld = (await availability()).days.flatMap((d) => d.slots).find((s) => s.start === oldStart)!.seatsLeft;
    const target = (await openSlots(10)).find((s) => s.start !== oldStart)!;
    const r1 = await ctx.applicant.web.put(`/api/v1/applications/${ctx.id}/appointment`, { slotStart: target.start });
    expect(r1.status).toBe(200);
    expect(r1.body).toMatchObject({ start: target.start, rescheduleCount: 1, reschedulesLeft: 1 });
    expect((await availability()).days.flatMap((d) => d.slots).find((s) => s.start === oldStart)!.seatsLeft).toBe(seatsOld + 1);
    expect((await client(app).get(`/api/v1/verify/${receiptToken}`)).body).toMatchObject({ valid: false, receiptStatus: 'SUPERSEDED' });
    expect((await latestMail(prisma, ctx.applicant.email, 'APPOINTMENT_CHANGED_APPLICANT')).mail?.subject).toMatch(/rescheduled/);

    const t2 = (await openSlots(12)).find((s) => s.start !== target.start)!;
    expect((await ctx.applicant.web.put(`/api/v1/applications/${ctx.id}/appointment`, { slotStart: t2.start })).status).toBe(200);
    const t3 = (await openSlots(14)).find((s) => s.start !== t2.start)!;
    const third = await ctx.applicant.web.put(`/api/v1/applications/${ctx.id}/appointment`, { slotStart: t3.start });
    expect(third.status).toBe(409);
    expect(third.body.code).toBe('RESCHEDULE_LIMIT');
    expect((await prisma.receipt.count({ where: { applicationId: ctx.id, type: 'APPOINTMENT', status: 'VALID' } }))).toBe(1);
  });

  it('cancel: seat freed, receipt cancelled, application Approved again and can book again', async () => {
    const cur = (await ctx.applicant.web.get(`/api/v1/applications/${ctx.id}/appointment`)).body;
    const r = await ctx.applicant.web.del(`/api/v1/applications/${ctx.id}/appointment`);
    expect(r.status).toBe(200);
    expect((await ctx.applicant.web.get(`/api/v1/applications/${ctx.id}`)).body).toMatchObject({ status: 'APPROVED', appointment: null });
    const rc = await prisma.receipt.findFirstOrThrow({ where: { appointmentId: cur.id } });
    expect(rc.status).toBe('CANCELLED');
    const again = (await openSlots(5))[0];
    expect((await ctx.applicant.web.post(`/api/v1/applications/${ctx.id}/appointment`, { slotStart: again.start })).status).toBe(201);
  });

  it('no changes within 24 hours of the appointment [BR-F5-02]', async () => {
    const cur = await prisma.appointment.findFirstOrThrow({ where: { applicationId: ctx.id, status: 'BOOKED' } });
    await prisma.appointment.update({ where: { id: cur.id }, data: { slotStart: new Date(Date.now() + 3 * 3_600_000), slotEnd: new Date(Date.now() + 3.5 * 3_600_000) } });
    const info = (await ctx.applicant.web.get(`/api/v1/applications/${ctx.id}/appointment`)).body;
    expect(info.changeBlocked).toMatch(/24 hours/);
    const c = await ctx.applicant.web.del(`/api/v1/applications/${ctx.id}/appointment`);
    expect(c.status).toBe(409);
    expect(c.body.code).toBe('CHANGE_CLOSED');
  });
});

describe('25. two simultaneous bookings for the last seat – only one succeeds [BR-A9-04]', () => {
  it('serialises the last seat', async () => {
    const [a, b] = await Promise.all([approved(), approved()]);
    const slot = (await openSlots(20))[0];
    await prisma.slotCounter.upsert({
      where: { missionId_slotStart: { missionId, slotStart: new Date(slot.start) } },
      create: { missionId, slotStart: new Date(slot.start), booked: slot.capacity - 1, capacity: slot.capacity },
      update: { booked: slot.capacity - 1 },
    });
    const [ra, rb] = await Promise.all([
      a.applicant.web.post(`/api/v1/applications/${a.id}/appointment`, { slotStart: slot.start }),
      b.applicant.web.post(`/api/v1/applications/${b.id}/appointment`, { slotStart: slot.start }),
    ]);
    const statuses = [ra.status, rb.status].sort();
    expect(statuses).toEqual([201, 409]);
    const loser = ra.status === 409 ? ra : rb;
    expect(loser.body).toMatchObject({ code: 'SLOT_FULL', message: 'Sorry, this slot was just booked. Please choose another.' });
    const counter = await prisma.slotCounter.findUniqueOrThrow({ where: { missionId_slotStart: { missionId, slotStart: new Date(slot.start) } } });
    expect(counter.booked).toBe(slot.capacity);
    // The loser's application is untouched and can book another slot
    const loserId = ra.status === 409 ? a.id : b.id;
    expect((await prisma.application.findUniqueOrThrow({ where: { id: loserId } })).status).toBe('APPROVED');
    expect(await prisma.appointment.count({ where: { applicationId: loserId } })).toBe(0);
  });
});
