import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../prisma.service.js';
import { applicantWithProfile, client, CRB_FORM, latestMail, registration, samplePdf, startApp, uniqueEmail } from '../test-utils.js';

let app: INestApplication;
let prisma: PrismaService;
let msId: string;

beforeAll(async () => {
  ({ app, prisma } = await startApp());
  msId = (await prisma.missionService.findFirstOrThrow({ where: { mission: { code: 'WAS' }, service: { code: 'CRB' } } })).id;
});
afterAll(() => app.close());

describe('apply → submit → auto-assign (demo steps 7–11)', () => {
  let web: Awaited<ReturnType<typeof applicantWithProfile>>['web'];
  let email: string;
  let id: string;
  let applicationNo: string;

  beforeAll(async () => {
    ({ web, email } = await applicantWithProfile(app, prisma));
  });

  it('refuses to start without a complete profile [BR-A2-01]', async () => {
    const other = client(app);
    const e = uniqueEmail('noprofile');
    await other.post('/api/v1/auth/register', registration(e));
    await other.post('/api/v1/auth/activate', { email: e, code: (await latestMail(prisma, e, 'ACTIVATION_CODE')).code });
    await other.post('/api/v1/auth/login', { email: e, password: 'Applicant@123', captchaId: '00000000-0000-4000-8000-000000000000', captchaAnswer: 'TESTPASS' });
    const res = await other.post('/api/v1/applications', { missionServiceId: msId, formData: {} });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PROFILE_INCOMPLETE');
  });

  it('step 2: the first save creates a SAVED draft with a WAS/CRB/YYYY/NNNNNN number [BR-A4-07]', async () => {
    expect((await web.get(`/api/v1/applications/open-check?missionServiceId=${msId}`)).body.open).toBeNull();
    const res = await web.post('/api/v1/applications', { missionServiceId: msId, formData: { childFirstName: 'Aarav' } });
    expect(res.status).toBe(201);
    ({ id, applicationNo } = res.body);
    expect(applicationNo).toMatch(new RegExp(`^WAS/CRB/${new Date().getFullYear()}/\\d{6}$`));
    const d = (await web.get(`/api/v1/applications/${id}`)).body;
    expect(d).toMatchObject({ status: 'SAVED', editable: true, formData: { childFirstName: 'Aarav' } });
    expect(d.requirements).toHaveLength(11);
    expect(d.prefill.passportNo).toMatch(/^T\d{8}$/);
    // Now an open application exists for the same Mission + service [BR-A4-06]
    expect((await web.get(`/api/v1/applications/open-check?missionServiceId=${msId}`)).body.open.applicationNo).toBe(applicationNo);
  });

  it('numbers are never reused – the next draft gets the next number', async () => {
    const other = await web.post('/api/v1/applications', { missionServiceId: msId, formData: {} });
    const n = (no: string) => Number(no.split('/')[3]);
    expect(n(other.body.applicationNo)).toBeGreaterThan(n(applicationNo));
    expect((await web.del(`/api/v1/applications/${other.body.id}`)).status).toBe(200);
    expect((await web.get(`/api/v1/applications/${other.body.id}`)).status).toBe(404);
  });

  it('validates the form: drafts accept partial data, “continue” needs everything [BR-A4-05]', async () => {
    const bad = await web.put(`/api/v1/applications/${id}/form`, { formData: { childDob: '01-01-2099' } });
    expect(bad.status).toBe(400);
    expect(bad.body.fieldErrors.childDob).toMatch(/future/);
    const partial = await web.put(`/api/v1/applications/${id}/form`, { formData: { childFirstName: 'Aarav' }, complete: true });
    expect(partial.body.fieldErrors.motherName).toBeTruthy();
    const ok = await web.put(`/api/v1/applications/${id}/form`, { formData: CRB_FORM, complete: true });
    expect(ok.status).toBe(200);
  });

  it('step 3: rejects a 3 MB file and an .exe renamed .pdf, accepts PDFs and converts images', async () => {
    const d = (await web.get(`/api/v1/applications/${id}`)).body;
    const req = d.requirements[0];
    const big = await web.upload(`/api/v1/applications/${id}/documents`, { requirementId: req.id }, { data: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(3 * 1024 * 1024)]), name: 'big.pdf' });
    expect(big.status).toBe(400);
    expect(big.body.fieldErrors.file).toMatch(/limit is 2 MB/);
    const exe = await web.upload(`/api/v1/applications/${id}/documents`, { requirementId: req.id }, { data: Buffer.from('MZ\x90\x00program'), name: 'certificate.pdf' });
    expect(exe.status).toBe(400);
    expect(exe.body.fieldErrors.file).toMatch(/not a real/);

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    for (const [i, r] of d.requirements.filter((x: { mandatory: boolean }) => x.mandatory).entries()) {
      const file = i === 0 ? { data: png, name: 'photo.of.certificate.png' } : { data: await samplePdf(r.name), name: `${r.code}.pdf` };
      const up = await web.upload(`/api/v1/applications/${id}/documents`, { requirementId: r.id }, file);
      expect(up.status, r.name).toBe(201);
    }
    const after = (await web.get(`/api/v1/applications/${id}`)).body;
    expect(after.documents).toHaveLength(10);
    expect(after.documents.find((x: { originalName: string }) => x.originalName.startsWith('photo')).originalName).toBe('photo.of.certificate.pdf');

    // Replace keeps one file per slot
    await web.upload(`/api/v1/applications/${id}/documents`, { requirementId: d.requirements[1].id }, { data: await samplePdf('new'), name: 'replacement.pdf' });
    const replaced = (await web.get(`/api/v1/applications/${id}`)).body;
    expect(replaced.documents).toHaveLength(10);
    expect(replaced.documents.some((x: { originalName: string }) => x.originalName === 'replacement.pdf')).toBe(true);
  });

  it('files are only served to their owner', async () => {
    const doc = (await web.get(`/api/v1/applications/${id}`)).body.documents[0];
    const own = await web.get(`/api/v1/files/${doc.fileId}`);
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toBe('application/pdf');
    const stranger = (await applicantWithProfile(app, prisma)).web;
    expect((await stranger.get(`/api/v1/files/${doc.fileId}`)).status).toBe(403);
    expect((await stranger.get(`/api/v1/applications/${id}`)).status).toBe(404);
  });

  it('step 4–5: submit needs the declaration, then goes SUBMITTED → ASSIGNED to a Washington officer', async () => {
    expect((await web.post(`/api/v1/applications/${id}/submit`, { declaration: false })).status).toBe(400);
    const res = await web.post(`/api/v1/applications/${id}/submit`, { declaration: true });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ASSIGNED');

    const a = await prisma.application.findUniqueOrThrow({ where: { id }, include: { statusHistory: { orderBy: { at: 'asc' } }, assignedOfficer: { include: { officerProfile: { include: { mission: true } } } } } });
    expect(a.assignedOfficer?.officerProfile?.mission.code).toBe('WAS');
    expect(Number(a.feeAmountAtSubmission)).toBe(20);
    expect(a.statusHistory.map((h) => `${h.fromStatus}>${h.toStatus}:${h.actorRole}`)).toEqual(['SAVED>SUBMITTED:APPLICANT', 'SUBMITTED>ASSIGNED:SYSTEM']);

    // Emails: confirmation to applicant, assignment to officer (step 11)
    expect((await latestMail(prisma, email, 'SUBMITTED_APPLICANT')).mail?.subject).toContain(applicationNo);
    expect((await latestMail(prisma, a.assignedOfficer!.email, 'ASSIGNED_OFFICER')).mail?.subject).toContain(applicationNo);

    // Dashboard: Total 1, Under Process 1; status Assigned in the recent table
    const dash = (await web.get('/api/v1/dashboard')).body;
    expect(dash.summary).toMatchObject({ total: 1, underProcess: 1 });
    expect(dash.recent[0]).toMatchObject({ applicationNo, status: 'ASSIGNED' });
    expect(Math.abs(new Date(dash.recent[0].submittedOn).getTime() - Date.now())).toBeLessThan(5 * 60_000);
  });

  it('is locked after submit: no edits, uploads, deletion or second submit', async () => {
    expect((await web.put(`/api/v1/applications/${id}/form`, { formData: CRB_FORM })).status).toBe(409);
    expect((await web.post(`/api/v1/applications/${id}/submit`, { declaration: true })).status).toBe(409);
    expect((await web.del(`/api/v1/applications/${id}`)).status).toBe(409);
    const d = (await web.get(`/api/v1/applications/${id}`)).body;
    expect(d.editable).toBe(false);
    expect(d.timeline.map((t: { label: string }) => t.label)).toEqual(['Submitted', 'Assigned']);
  });

  it('lists the application with tab counts and serves the PDF', async () => {
    const list = (await web.get('/api/v1/applications?tab=in-progress')).body;
    expect(list.counts).toMatchObject({ all: 1, 'in-progress': 1, drafts: 0 });
    expect(list.items[0]).toMatchObject({ applicationNo, nextAction: 'VIEW', mission: 'Embassy of India, Washington' });
    expect((await web.get('/api/v1/applications?q=nothing-matches')).body.items).toHaveLength(0);
    const pdf = await web.get(`/api/v1/applications/${id}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('refuses submit when mandatory documents are missing [BR-A5-01]', async () => {
    const draft = await web.post('/api/v1/applications', { missionServiceId: msId, formData: CRB_FORM });
    const res = await web.post(`/api/v1/applications/${draft.body.id}/submit`, { declaration: true });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fieldErrors).filter((k) => k.startsWith('doc:'))).toHaveLength(10);
  });
});

describe('draft clean-up cron [BR-A4-08]', () => {
  it('needs the cron secret', async () => {
    expect((await client(app).get('/api/v1/cron/drafts')).status).toBe(401);
  });
});
