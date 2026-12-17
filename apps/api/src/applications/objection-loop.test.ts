import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../prisma.service.js';
import { applicantWithProfile, assignedOfficer, CRB_FORM, latestMail, samplePdf, startApp, submitCrb } from '../test-utils.js';

let app: INestApplication;
let prisma: PrismaService;

beforeAll(async () => {
  ({ app, prisma } = await startApp());
});
afterAll(() => app.close());

type Detail = {
  status: string;
  currentVersion: number;
  formData: Record<string, string>;
  requirements: { id: string; code: string }[];
  documents: { id: string; requirementId: string; fileId: string; pending?: boolean }[];
  response: { version: number; changed: boolean } | null;
  timeline: { status: string; remarks: string | null }[];
};

describe('objection loop (demo steps 17–21)', () => {
  let applicant: Awaited<ReturnType<typeof applicantWithProfile>>;
  let officer: Awaited<ReturnType<typeof assignedOfficer>>;
  let id: string;
  let motherReq: string;
  let originalFileId: string;

  beforeAll(async () => {
    applicant = await applicantWithProfile(app, prisma);
    ({ id } = await submitCrb(applicant.web, prisma));
    officer = await assignedOfficer(app, prisma, id);
    await officer.web.get(`/api/v1/officer/applications/${id}`);
    await officer.web.post(`/api/v1/officer/applications/${id}/objection`, { remarks: 'Passport copy not clear', flaggedDocuments: ['MOTHER_PASSPORT'] });
    const d = (await applicant.web.get(`/api/v1/applications/${id}?working=1`)).body as Detail;
    motherReq = d.requirements.find((r) => r.code === 'MOTHER_PASSPORT')!.id;
    originalFileId = d.documents.find((x) => x.requirementId === motherReq)!.fileId;
  });

  it('17–18. the respond copy starts unchanged; resubmitting without changes is blocked [BR-A7-04]', async () => {
    const d = (await applicant.web.get(`/api/v1/applications/${id}?working=1`)).body as Detail;
    expect(d.status).toBe('OBJECTION_RAISED');
    expect(d.response).toEqual({ version: 2, changed: false });
    const r = await applicant.web.post(`/api/v1/applications/${id}/resubmit`, { declaration: true });
    expect(r.status).toBe(400);
    expect(r.body.message).toBe('You haven’t changed anything since the objection.');
    // Saving the same form again is still "no change"
    await applicant.web.put(`/api/v1/applications/${id}/form`, { formData: CRB_FORM });
    expect(((await applicant.web.get(`/api/v1/applications/${id}?working=1`)).body as Detail).response?.changed).toBe(false);
  });

  it('the original sent document cannot be removed – only replaced', async () => {
    const d = (await applicant.web.get(`/api/v1/applications/${id}?working=1`)).body as Detail;
    const original = d.documents.find((x) => x.requirementId === motherReq)!;
    const r = await applicant.web.del(`/api/v1/applications/${id}/documents/${original.id}`);
    expect(r.status).toBe(409);
  });

  it('19. replacing a document is private until resubmit; the officer still sees version 1', async () => {
    const up = await applicant.web.upload(`/api/v1/applications/${id}/documents`, { requirementId: motherReq }, { data: await samplePdf('Clear copy'), name: 'mother-passport-clear.pdf' });
    expect(up.status).toBe(201);
    expect(up.body.pending).toBe(true);
    const working = (await applicant.web.get(`/api/v1/applications/${id}?working=1`)).body as Detail;
    expect(working.response?.changed).toBe(true);
    expect(working.documents.find((x) => x.requirementId === motherReq)).toMatchObject({ fileId: up.body.fileId, pending: true });
    // Not yet visible to the officer, nor on the applicant's normal detail view
    const off = (await officer.web.get(`/api/v1/officer/applications/${id}`)).body as { currentVersion: number; documents: { fileId: string }[] };
    expect(off.currentVersion).toBe(1);
    expect(off.documents.map((x) => x.fileId)).toContain(originalFileId);
    expect(off.documents.map((x) => x.fileId)).not.toContain(up.body.fileId);
    const plain = (await applicant.web.get(`/api/v1/applications/${id}`)).body as Detail;
    expect(plain.documents.find((x) => x.requirementId === motherReq)?.fileId).toBe(originalFileId);
  });

  it('19. resubmit: version 2, Resubmitted, same officer, emails; both rounds in the timeline [BR-A7-05/06]', async () => {
    expect((await applicant.web.post(`/api/v1/applications/${id}/resubmit`, { declaration: false })).status).toBe(400);
    const r = await applicant.web.post(`/api/v1/applications/${id}/resubmit`, { declaration: true });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'RESUBMITTED', version: 2 });

    const a = await prisma.application.findUniqueOrThrow({ where: { id }, include: { versions: true, objections: true } });
    expect(a).toMatchObject({ status: 'RESUBMITTED', currentVersion: 2, assignedOfficerId: officer.officerId });
    expect(a.versions.every((v) => v.submittedAt)).toBe(true);
    expect(a.versions.find((v) => v.versionNo === 2)?.objectionId).toBe(a.objections[0].id);
    expect(a.objections[0].resolvedAt).toBeTruthy();

    const d = (await applicant.web.get(`/api/v1/applications/${id}`)).body as Detail;
    expect(d.timeline.map((t) => t.status)).toEqual(expect.arrayContaining(['OBJECTION_RAISED', 'RESUBMITTED']));
    expect(d.documents.every((x) => !x.pending)).toBe(true);
    expect((await latestMail(prisma, applicant.email, 'RESUBMITTED_APPLICANT')).mail).toBeTruthy();
    expect((await latestMail(prisma, officer.email, 'RESUBMITTED_OFFICER')).mail).toBeTruthy();
    // The form is no longer editable
    expect((await applicant.web.put(`/api/v1/applications/${id}/form`, { formData: CRB_FORM })).status).toBe(409);
  });

  it('20. officer: Resubmitted card, version 2 of 2, Mother’s passport marked Replaced, original kept', async () => {
    const dash = (await officer.web.get('/api/v1/officer/dashboard')).body;
    expect(dash.cards.resubmitted).toBeGreaterThanOrEqual(1);
    expect(dash.queue[0].status).toBe('RESUBMITTED');
    const d = (await officer.web.get(`/api/v1/officer/applications/${id}`)).body as {
      status: string;
      currentVersion: number;
      previousFormData: object | null;
      documents: { requirementId: string; change: string; fileId: string }[];
    };
    expect(d.status).toBe('UNDER_SCRUTINY');
    expect(d.currentVersion).toBe(2);
    expect(d.previousFormData).toBeTruthy();
    expect(d.documents.find((x) => x.requirementId === motherReq)?.change).toBe('replaced');
    expect(d.documents.filter((x) => x.change === 'replaced')).toHaveLength(1);
    expect(d.documents.filter((x) => x.change === 'unchanged')).toHaveLength(9);
    // The replaced original is still stored and openable by the officer
    expect((await officer.web.get(`/api/v1/files/${originalFileId}`)).status).toBe(200);
  });

  it('21. approve after resubmission: receipt emailed', async () => {
    expect((await officer.web.post(`/api/v1/officer/applications/${id}/approve`, {})).status).toBe(200);
    expect((await latestMail(prisma, applicant.email, 'APPROVED_APPLICANT')).mail).toBeTruthy();
    expect((await applicant.web.post(`/api/v1/applications/${id}/resubmit`, { declaration: true })).status).toBe(409);
  });
});

describe('a form-only correction counts as a change; a second objection round works', () => {
  it('changes a flagged field, resubmits, and can be objected and resubmitted again', async () => {
    const applicant = await applicantWithProfile(app, prisma);
    const { id } = await submitCrb(applicant.web, prisma);
    const officer = await assignedOfficer(app, prisma, id);
    await officer.web.get(`/api/v1/officer/applications/${id}`);
    await officer.web.post(`/api/v1/officer/applications/${id}/objection`, { remarks: 'MHA number does not match', flaggedFields: ['mhaRegistrationNo'] });

    const bad = await applicant.web.put(`/api/v1/applications/${id}/form`, { formData: { ...CRB_FORM, childDob: '31-02-2026' }, complete: true });
    expect(bad.status).toBe(400);
    await applicant.web.put(`/api/v1/applications/${id}/form`, { formData: { ...CRB_FORM, mhaRegistrationNo: 'MHA/2026-9999' }, complete: true });
    expect((await applicant.web.post(`/api/v1/applications/${id}/resubmit`, { declaration: true })).status).toBe(200);

    const d = (await officer.web.get(`/api/v1/officer/applications/${id}`)).body;
    expect(d.formData.mhaRegistrationNo).toBe('MHA/2026-9999');
    expect(d.previousFormData.mhaRegistrationNo).toBe('MHA/2026-1234');

    // Round 2
    await officer.web.post(`/api/v1/officer/applications/${id}/objection`, { remarks: 'Please also sign the form', flaggedDocuments: ['MISC_FORM'] });
    const w = (await applicant.web.get(`/api/v1/applications/${id}?working=1`)).body as Detail;
    expect(w.response).toEqual({ version: 3, changed: false });
    expect(w.formData.mhaRegistrationNo).toBe('MHA/2026-9999');
    const req = w.requirements.find((r) => r.code === 'MISC_FORM')!;
    await applicant.web.upload(`/api/v1/applications/${id}/documents`, { requirementId: req.id }, { data: await samplePdf('Signed'), name: 'signed.pdf' });
    expect((await applicant.web.post(`/api/v1/applications/${id}/resubmit`, { declaration: true })).status).toBe(200);
    const o = (await officer.web.get(`/api/v1/officer/applications/${id}`)).body;
    expect(o.currentVersion).toBe(3);
    expect(o.documents.filter((x: { change: string }) => x.change === 'replaced')).toHaveLength(1);
    const rounds = await prisma.objection.findMany({ where: { applicationId: id }, orderBy: { round: 'asc' } });
    expect(rounds.map((r) => r.round)).toEqual([1, 2]);
  });
});
