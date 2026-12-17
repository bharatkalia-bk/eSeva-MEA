import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../prisma.service.js';
import { applicantWithProfile, assignedOfficer, client, latestMail, startApp, submitCrb } from '../test-utils.js';

let app: INestApplication;
let prisma: PrismaService;

beforeAll(async () => {
  ({ app, prisma } = await startApp());
});
afterAll(() => app.close());

describe('officer review (demo steps 12–16)', () => {
  let applicant: Awaited<ReturnType<typeof applicantWithProfile>>;
  let officer: Awaited<ReturnType<typeof assignedOfficer>>;
  let id: string;
  let applicationNo: string;

  beforeAll(async () => {
    applicant = await applicantWithProfile(app, prisma);
    ({ id, applicationNo } = await submitCrb(applicant.web, prisma));
    officer = await assignedOfficer(app, prisma, id);
  });

  it('12. the dashboard and queue show the new application; others cannot see it [BR-O2-01]', async () => {
    const d = (await officer.web.get('/api/v1/officer/dashboard')).body;
    expect(d.mission.name).toBe('Embassy of India, Washington');
    expect(d.cards.new).toBeGreaterThanOrEqual(1);
    // My queue: at most 8, resubmitted first, then oldest received first [BR-O2-03] (the new one may be further down)
    expect(d.queue.length).toBeLessThanOrEqual(8);
    const rank = (q: { status: string }) => (q.status === 'RESUBMITTED' ? 0 : 1);
    for (let i = 1; i < d.queue.length; i++) {
      const [p, c] = [d.queue[i - 1], d.queue[i]];
      expect(rank(p) < rank(c) || (rank(p) === rank(c) && (p.receivedOn ?? '') <= (c.receivedOn ?? ''))).toBe(true);
    }
    const q = (await officer.web.get(`/api/v1/officer/applications?tab=new&q=${encodeURIComponent(applicationNo)}`)).body;
    expect(q.items).toHaveLength(1);
    expect(q.items[0].passportMasked).toMatch(/^\*+\d{4}$/);

    // The applicant cannot use officer routes; another officer cannot open it
    expect((await applicant.web.get('/api/v1/officer/dashboard')).status).toBe(403);
    const other = await prisma.officerProfile.findFirstOrThrow({ where: { mission: { code: 'WAS' }, active: true, userId: { not: officer.officerId } } });
    const otherApp = await prisma.application.create({
      data: {
        applicationNo: `WAS/CRB/2026/9${Math.floor(Math.random() * 1e5).toString().padStart(5, '0')}`,
        applicantId: (await prisma.user.findUniqueOrThrow({ where: { email: applicant.email } })).id,
        missionId: other.missionId,
        serviceId: (await prisma.application.findUniqueOrThrow({ where: { id } })).serviceId,
        missionServiceId: (await prisma.application.findUniqueOrThrow({ where: { id } })).missionServiceId,
        status: 'ASSIGNED',
        assignedOfficerId: other.userId,
      },
    });
    expect((await officer.web.get(`/api/v1/officer/applications/${otherApp.id}`)).status).toBe(404);
    await prisma.application.delete({ where: { id: otherApp.id } });
  });

  it('13. opening it sets Under scrutiny and returns form, documents and actions [BR-O3-01]', async () => {
    const d = (await officer.web.get(`/api/v1/officer/applications/${id}`)).body;
    expect(d.status).toBe('UNDER_SCRUTINY');
    expect(d.documents).toHaveLength(10);
    expect(d.formData.childFirstName).toBe('Aarav');
    expect(d.actions).toEqual({ approve: null, reject: null, objection: null });
    // Officers can open the applicant's documents
    expect((await officer.web.get(`/api/v1/files/${d.documents[0].fileId}`)).status).toBe(200);
  });

  it('14. raises an objection with a flagged document and an internal note', async () => {
    const short = await officer.web.post(`/api/v1/officer/applications/${id}/objection`, { remarks: 'Too short' });
    expect(short.status).toBe(400);
    const badFlag = await officer.web.post(`/api/v1/officer/applications/${id}/objection`, { remarks: 'Passport copy not clear', flaggedDocuments: ['NOT_A_DOC'] });
    expect(badFlag.status).toBe(400);
    const res = await officer.web.post(`/api/v1/officer/applications/${id}/objection`, {
      remarks: 'Passport copy not clear',
      flaggedDocuments: ['MOTHER_PASSPORT'],
      flaggedFields: ['motherPassportNo'],
      internalRemarks: 'INTERNAL-ONLY: check with consul',
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('OBJECTION_RAISED');
  });

  it('15. approve / reject are refused while the objection is open [BR-O3-06]', async () => {
    const d = (await officer.web.get(`/api/v1/officer/applications/${id}`)).body;
    expect(d.actions.approve).toBe('Waiting for the applicant’s response');
    expect((await officer.web.post(`/api/v1/officer/applications/${id}/approve`, {})).status).toBe(409);
    expect((await officer.web.post(`/api/v1/officer/applications/${id}/reject`, { reasonCode: 'OTHER', remarks: 'Should not be possible now' })).status).toBe(409);
    expect(d.history.some((h: { internalRemarks: string | null }) => h.internalRemarks?.includes('INTERNAL-ONLY'))).toBe(true);
  });

  it('16. the applicant gets the public remark only – never the internal note [BR-A10-03]', async () => {
    const mail = (await latestMail(prisma, applicant.email, 'OBJECTION_APPLICANT')).mail!;
    expect(mail.body).toContain('Passport copy not clear');
    expect(mail.body).not.toContain('INTERNAL-ONLY');
    const seen = (await applicant.web.get(`/api/v1/applications/${id}`)).body;
    expect(seen.status).toBe('OBJECTION_RAISED');
    expect(seen.objection).toMatchObject({ remarks: 'Passport copy not clear', flaggedDocuments: ['MOTHER_PASSPORT'] });
    expect(JSON.stringify(seen)).not.toContain('INTERNAL-ONLY');
    const dash = (await applicant.web.get('/api/v1/dashboard')).body;
    expect(dash.summary.objected).toBe(1);
    expect(dash.actionItems[0]).toMatchObject({ type: 'OBJECTION', remark: 'Passport copy not clear' });
  });
});

describe('approve: acknowledgement receipt with QR [BR-A8-01]', () => {
  it('approves, issues a receipt PDF and emails it; the applicant can book', async () => {
    const applicant = await applicantWithProfile(app, prisma);
    const { id } = await submitCrb(applicant.web, prisma);
    const officer = await assignedOfficer(app, prisma, id);
    await officer.web.get(`/api/v1/officer/applications/${id}`);
    const res = await officer.web.post(`/api/v1/officer/applications/${id}/approve`, { remarks: 'All in order', internalRemarks: 'fast-tracked' });
    expect(res.status).toBe(200);

    const receipt = await prisma.receipt.findFirstOrThrow({ where: { applicationId: id }, include: { file: true } });
    expect(receipt).toMatchObject({ type: 'ACKNOWLEDGEMENT', status: 'VALID' });
    expect(receipt.qrToken.length).toBeGreaterThan(16);
    const pdf = await applicant.web.get(`/api/v1/files/${receipt.fileId}`);
    expect(pdf.status).toBe(200);
    expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe('%PDF-');

    expect((await latestMail(prisma, applicant.email, 'APPROVED_APPLICANT')).mail).toBeTruthy();
    const seen = (await applicant.web.get(`/api/v1/applications/${id}`)).body;
    expect(seen.receipts).toEqual([expect.objectContaining({ type: 'ACKNOWLEDGEMENT', status: 'VALID', fileId: receipt.fileId })]);

    // Public QR verification: masked name, no passport or email [BR-A8-05]
    const v = await client(app).get(`/api/v1/verify/${receipt.qrToken}`);
    expect(v.status).toBe(200);
    expect(v.body).toMatchObject({ valid: true, status: 'Approved', mission: 'Embassy of India, Washington' });
    expect(v.body.applicant).toMatch(/^\w\*+\w /);
    expect(JSON.stringify(v.body)).not.toMatch(/passport|@/i);
    expect((await client(app).get('/api/v1/verify/not-a-real-token-123')).status).toBe(404);
    const dash = (await applicant.web.get('/api/v1/dashboard')).body;
    expect(dash.actionItems.some((i: { type: string }) => i.type === 'BOOK_APPOINTMENT')).toBe(true);
    const d = (await officer.web.get(`/api/v1/officer/applications/${id}`)).body;
    expect(d.actions.approve).toBe('Already approved');
  });
});

describe('reject path (demo step 26) [BR-O3-05]', () => {
  it('rejects with reason + remarks; final, no further actions', async () => {
    const applicant = await applicantWithProfile(app, prisma);
    const { id } = await submitCrb(applicant.web, prisma);
    const officer = await assignedOfficer(app, prisma, id);
    await officer.web.get(`/api/v1/officer/applications/${id}`);
    const reasons = (await officer.web.get('/api/v1/officer/rejection-reasons')).body;
    expect(reasons.map((r: { code: string }) => r.code)).toContain('DUPLICATE');
    expect((await officer.web.post(`/api/v1/officer/applications/${id}/reject`, { reasonCode: 'DUPLICATE', remarks: '' })).status).toBe(400);
    const res = await officer.web.post(`/api/v1/officer/applications/${id}/reject`, { reasonCode: 'DUPLICATE', remarks: 'Same child already registered under WAS/CRB/2026/000010' });
    expect(res.status).toBe(200);

    const seen = (await applicant.web.get(`/api/v1/applications/${id}`)).body;
    expect(seen.status).toBe('REJECTED');
    expect(seen.timeline.at(-1).remarks).toContain('Duplicate application');
    expect((await applicant.web.get('/api/v1/dashboard')).body.summary.rejected).toBe(1);
    expect((await officer.web.post(`/api/v1/officer/applications/${id}/approve`, {})).status).toBe(409);
    expect((await latestMail(prisma, applicant.email, 'REJECTED_APPLICANT')).mail?.body).toContain('Duplicate application');
  });

  it('records internal notes and audit entries with IP [BR-O3-07]', async () => {
    const applicant = await applicantWithProfile(app, prisma);
    const { id } = await submitCrb(applicant.web, prisma);
    const officer = await assignedOfficer(app, prisma, id);
    await officer.web.get(`/api/v1/officer/applications/${id}`);
    expect((await officer.web.post(`/api/v1/officer/applications/${id}/notes`, { text: 'Called the applicant' })).status).toBe(201);
    const d = (await officer.web.get(`/api/v1/officer/applications/${id}`)).body;
    expect(d.history.some((h: { kind: string; internalRemarks: string }) => h.kind === 'note' && h.internalRemarks === 'Called the applicant')).toBe(true);
    const audit = await prisma.auditLog.findMany({ where: { entityId: id, role: 'OFFICER' } });
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['OPENED_FOR_SCRUTINY', 'INTERNAL_NOTE']));
    expect(audit.every((a) => !!a.ip)).toBe(true);
  });
});
