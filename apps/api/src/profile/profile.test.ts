import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../prisma.service.js';
import { CAPTCHA, client, latestMail, registration, startApp, uniqueEmail } from '../test-utils.js';

let app: INestApplication;
let prisma: PrismaService;

beforeAll(async () => {
  ({ app, prisma } = await startApp());
});
afterAll(() => app.close());

async function newApplicant() {
  const email = uniqueEmail('profile');
  const web = client(app);
  await web.post('/api/v1/auth/register', registration(email));
  await web.post('/api/v1/auth/activate', { email, code: (await latestMail(prisma, email, 'ACTIVATION_CODE')).code });
  await web.post('/api/v1/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });
  return { web, email };
}

const PASSPORT = { passportIssueDate: '11-03-2019', passportIssuePlace: 'New Delhi', passportExpiryDate: '10-03-2029' };
const PERSONAL = {
  gender: 'Female',
  placeOfBirth: 'Pune',
  countryOfBirth: 'India',
  occupation: 'Teacher',
  fatherName: 'Ravi Applicant',
  motherName: 'Meena Applicant',
  maritalStatus: 'Single',
  spouseName: '',
};
const CONTACT = {
  mobileCountry: 'US',
  mobile: '2025550143',
  altMobile: '',
  currentAddress: { line1: '1600 K Street NW', line2: 'Apt 5', city: 'Washington', state: 'DC', postalCode: '20006', country: 'United States of America' },
  permanentAddressIndia: { line1: '12 Mall Road', line2: '', city: 'Pune', district: 'Pune', state: 'Maharashtra', pin: '411001' },
};

describe('complete profile (demo step 6) [BR-A2-01..05]', () => {
  it('starts incomplete and blocks applying', async () => {
    const { web } = await newApplicant();
    const profile = (await web.get('/api/v1/profile')).body;
    expect(profile.sections).toEqual({ passport: false, personal: false, contact: false });
    expect(profile.passportNo).toMatch(/^T\d{8}$/);
    const dash = (await web.get('/api/v1/dashboard')).body;
    expect(dash.canApply.ok).toBe(false);
    expect(dash.summary).toEqual({ total: 0, underProcess: 0, approved: 0, objected: 0, rejected: 0 });
  });

  it('validates each section on the server', async () => {
    const { web } = await newApplicant();
    const badPassport = await web.agent
      .put('/api/v1/profile/passport')
      .set('X-CSRF-Token', 'x')
      .send(PASSPORT);
    expect(badPassport.status).toBe(403); // CSRF still required on PUT

    const put = (path: string, body: object) => web.put(path, body);
    const wrongDates = await put('/api/v1/profile/passport', { ...PASSPORT, passportExpiryDate: '01-01-2019' });
    expect(wrongDates.status).toBe(400);
    expect(wrongDates.body.fieldErrors.passportExpiryDate).toMatch(/after the issue date/);

    const married = await put('/api/v1/profile/personal', { ...PERSONAL, maritalStatus: 'Married', spouseName: '' });
    expect(married.body.fieldErrors.spouseName).toMatch(/spouse/);

    const address = await put('/api/v1/profile/contact', { ...CONTACT, currentAddress: { ...CONTACT.currentAddress, line1: '22 22' } });
    expect(address.body.fieldErrors['currentAddress.line1']).toMatch(/letters/);
    const pin = await put('/api/v1/profile/contact', { ...CONTACT, permanentAddressIndia: { ...CONTACT.permanentAddressIndia, pin: '12345' } });
    expect(pin.body.fieldErrors['permanentAddressIndia.pin']).toMatch(/6-digit/);
  });

  it('saves the three sections, marks the profile complete and logs changes', async () => {
    const { web, email } = await newApplicant();
    expect((await web.put('/api/v1/profile/passport', PASSPORT)).status).toBe(200);
    expect((await web.put('/api/v1/profile/personal', PERSONAL)).body.completedAt).toBeNull();
    const done = (await web.put('/api/v1/profile/contact', CONTACT)).body;
    expect(done.sections).toEqual({ passport: true, personal: true, contact: true });
    expect(done.completedAt).toBeTruthy();
    expect((await web.get('/api/v1/me')).body.profileComplete).toBe(true);
    expect((await web.get('/api/v1/dashboard')).body.canApply.ok).toBe(true);

    // Edit later: only changed fields are logged [BR-A2-05]
    await web.put('/api/v1/profile/personal', { ...PERSONAL, occupation: 'Principal' });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const logs = await prisma.profileChangeLog.findMany({ where: { userId: user.id, field: 'occupation' }, orderBy: { at: 'asc' } });
    expect(logs.map((l) => l.newValue)).toEqual(['"Teacher"', '"Principal"']);
  });

  it('is only for applicants', async () => {
    expect((await client(app).get('/api/v1/profile')).status).toBe(401);
  });
});

describe('applicant dashboard with the demo seed (matches the design)', () => {
  it('shows the reference numbers, actions, journey and recent applications', async () => {
    const demo = await prisma.user.findUnique({ where: { email: 'applicant.demo@mea.test' } });
    if (!demo) return; // demo seed not loaded
    const web = client(app);
    await prisma.user.update({ where: { id: demo.id }, data: { failedLogins: 0, lockedUntil: null } });
    expect((await web.post('/api/v1/auth/login', { email: 'applicant.demo@mea.test', password: 'Applicant@123', ...CAPTCHA })).status).toBe(200);
    const d = (await web.get('/api/v1/dashboard')).body;

    expect(d.summary).toEqual({ total: 6, underProcess: 2, approved: 2, objected: 1, rejected: 1 });
    const types = d.actionItems.map((i: { type: string }) => i.type);
    expect(types.slice(0, 2)).toEqual(['OBJECTION', 'BOOK_APPOINTMENT']);
    expect(types).toContain('PASSPORT_EXPIRY');
    expect(d.actionItems[0]).toMatchObject({ applicationNo: 'WAS/CRB/2026/000124', missionCity: 'Washington', remark: "Mother's passport copy is not clear" });

    expect(d.journey.applicationNo).toBe('WAS/CRB/2026/000124');
    expect(d.journey.steps.map((s: { label: string; state: string }) => `${s.label}:${s.state}`)).toEqual([
      'Submitted:done',
      'Assigned:done',
      'Scrutiny:done',
      'Objection:warning',
      'Approved:pending',
      'Appointment:pending',
      'Completed:pending',
    ]);
    expect(d.recent.map((r: { applicationNo: string }) => r.applicationNo)).toEqual([
      'WAS/CRB/2026/000124',
      'WAS/CRD/2026/000098',
      'WAS/DRB/2026/000087',
      'WAS/CRB/2026/000110',
    ]);
    expect(d.notices.mission.name).toBe('Embassy of India, Washington');
    expect(d.notices.notices.map((n: { title: string }) => n.title)[0]).toBe('Holiday closure');
    expect(d.needsAction).toBe(2);
  });
});
