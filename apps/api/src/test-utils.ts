import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from './create-app.js';
import { PrismaService } from './prisma.service.js';

export const CAPTCHA = { captchaId: '00000000-0000-4000-8000-000000000000', captchaAnswer: 'TESTPASS' };

export async function startApp() {
  const app = await createApp();
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** A cookie-keeping client that sends the CSRF header like the web app does. */
export function client(app: INestApplication) {
  const agent = request.agent(app.getHttpServer());
  let csrf = '';
  const ensure = async () => {
    if (csrf) return;
    const res = await agent.get('/api/v1/auth/csrf');
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('eseva_csrf='));
    csrf = cookie?.split(';')[0].split('=')[1] ?? '';
  };
  return {
    agent,
    get: (url: string) => agent.get(url),
    post: async (url: string, body?: object) => {
      await ensure();
      return agent.post(url).set('X-CSRF-Token', csrf).send(body ?? {});
    },
    /** POST with extra request headers */
    postWith: async (url: string, body: object, headers: Record<string, string>) => {
      await ensure();
      return agent.post(url).set('X-CSRF-Token', csrf).set(headers).send(body);
    },
    del: async (url: string) => {
      await ensure();
      return agent.delete(url).set('X-CSRF-Token', csrf);
    },
    upload: async (url: string, fields: Record<string, string>, file: { data: Buffer; name: string }) => {
      await ensure();
      let r = agent.post(url).set('X-CSRF-Token', csrf);
      for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
      return r.attach('file', file.data, file.name);
    },
    put: async (url: string, body?: object) => {
      await ensure();
      return agent.put(url).set('X-CSRF-Token', csrf).send(body ?? {});
    },
  };
}

export const uniqueEmail = (tag: string) => `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
export const uniquePassport = () => `T${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

export function registration(email: string, passportNo = uniquePassport()) {
  return {
    firstName: 'Test',
    surname: 'Applicant',
    email,
    mobileCountry: 'US',
    mobile: '2025550143',
    dob: '12-04-1990',
    passportNo,
    nationality: 'INDIA',
    password: 'Applicant@123',
    confirmPassword: 'Applicant@123',
    acceptTerms: true,
    ...CAPTCHA,
  };
}

/** Reads the 6-digit code / link token from the latest email to this address. */
export async function latestMail(prisma: PrismaService, to: string, event: string) {
  const mail = await prisma.emailLog.findFirst({ where: { to, event }, orderBy: { createdAt: 'desc' } });
  return {
    mail,
    code: mail?.body?.match(/\b(\d{6})\b/)?.[1],
    token: mail?.body?.match(/token=([\w-]+)/)?.[1],
  };
}

/** Registers, activates, logs in and completes the profile of a new applicant. */
export async function applicantWithProfile(app: INestApplication, prisma: PrismaService) {
  const email = uniqueEmail('apply');
  const web = client(app);
  await web.post('/api/v1/auth/register', registration(email));
  await web.post('/api/v1/auth/activate', { email, code: (await latestMail(prisma, email, 'ACTIVATION_CODE')).code });
  await web.post('/api/v1/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });
  await web.put('/api/v1/profile/passport', { passportIssueDate: '11-03-2019', passportIssuePlace: 'New Delhi', passportExpiryDate: '10-03-2029' });
  await web.put('/api/v1/profile/personal', { gender: 'Male', placeOfBirth: 'Pune', countryOfBirth: 'India', occupation: 'Engineer', fatherName: 'Test Applicant', motherName: 'Mira Applicant', maritalStatus: 'Married', spouseName: 'Sara Applicant' });
  await web.put('/api/v1/profile/contact', {
    mobileCountry: 'US',
    mobile: '2025550143',
    altMobile: '',
    currentAddress: { line1: '1600 K Street NW', line2: '', city: 'Washington', state: 'DC', postalCode: '20006', country: 'United States' },
    permanentAddressIndia: { line1: '12 Mall Road', line2: '', city: 'Pune', district: 'Pune', state: 'Maharashtra', pin: '411001' },
  });
  return { web, email };
}

/** A small one-page PDF with some text, for uploads. */
export async function samplePdf(text = 'Sample document') {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text);
  return Buffer.from(await doc.save());
}

/** Complete Certificate of Registration of Birth form (PRD §10.1). */
export const CRB_FORM = {
  childFirstName: 'Aarav',
  childSurname: 'Applicant',
  childDob: '02-11-2026',
  childPlaceOfBirth: 'Washington DC',
  childGender: 'Male',
  childCountryOfBirth: 'United States',
  childNationality: 'India',
  mhaRegistrationNo: 'MHA/2026-1234',
  fatherName: 'Test Applicant',
  fatherRankProfession: 'Engineer',
  fatherNationality: 'India',
  fatherPassportNo: 'Z1234567',
  fatherPassportIssueDate: '11-03-2019',
  fatherPassportIssuePlace: 'New Delhi',
  fatherPassportExpiryDate: '10-03-2029',
  motherName: 'Sara Applicant',
  motherNationality: 'India',
  motherPassportNo: 'Y7654321',
  motherPassportIssueDate: '05-06-2020',
  motherPassportIssuePlace: 'Mumbai',
  motherPassportExpiryDate: '04-06-2030',
  presentAddress: '1600 K Street NW, Washington DC 20006',
  permanentAddressIndia: '12 Mall Road, Pune, Maharashtra 411001',
};

/** Creates a draft, fills the CRB form, uploads all mandatory documents and submits it. */
export async function submitCrb(web: ReturnType<typeof client>, prisma: PrismaService) {
  const ms = await prisma.missionService.findFirstOrThrow({ where: { mission: { code: 'WAS' }, service: { code: 'CRB' } } });
  const draft = (await web.post('/api/v1/applications', { missionServiceId: ms.id, formData: CRB_FORM })).body as { id: string; applicationNo: string };
  const detail = (await web.get(`/api/v1/applications/${draft.id}`)).body as { requirements: { id: string; mandatory: boolean; name: string }[] };
  for (const r of detail.requirements.filter((x) => x.mandatory)) {
    await web.upload(`/api/v1/applications/${draft.id}/documents`, { requirementId: r.id }, { data: await samplePdf(r.name), name: `${r.name}.pdf` });
  }
  const res = await web.post(`/api/v1/applications/${draft.id}/submit`, { declaration: true });
  if (res.status !== 200) throw new Error(`submit failed: ${JSON.stringify(res.body)}`);
  return draft;
}

/** Logs in as the officer an application was assigned to (sets a known test password first). */
export async function assignedOfficer(app: INestApplication, prisma: PrismaService, applicationId: string) {
  const a = await prisma.application.findUniqueOrThrow({ where: { id: applicationId }, include: { assignedOfficer: true } });
  const bcrypt = (await import('bcryptjs')).default;
  await prisma.user.update({ where: { id: a.assignedOfficerId! }, data: { passwordHash: await bcrypt.hash('Officer@123', 4), mustChangePassword: false, failedLogins: 0, lockedUntil: null } });
  const web = client(app);
  const r = await web.post('/api/v1/auth/login', { email: a.assignedOfficer!.email, password: 'Officer@123', ...CAPTCHA });
  if (r.status !== 200) throw new Error(`officer login failed: ${JSON.stringify(r.body)}`);
  return { web, officerId: a.assignedOfficerId!, email: a.assignedOfficer!.email };
}
