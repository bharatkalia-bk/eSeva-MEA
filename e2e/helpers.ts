import { expect, type Browser, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PDFDocument } from 'pdf-lib';

/** Shared helpers for the officer / objection browser tests. Need the local test captcha and dev outbox. */
export const CAPTCHA = { captchaId: '00000000-0000-4000-8000-000000000000', captchaAnswer: 'TESTPASS' };
export const OFFICERS = ['officer.was1@mea.test', 'officer.was2@mea.test'];

export async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

export async function csrf(page: Page) {
  await page.request.get('/api/v1/auth/csrf');
  return (await page.context().cookies()).find((c) => c.name === 'eseva_csrf')?.value ?? '';
}

export async function call(page: Page, method: 'post' | 'put', path: string, data: object) {
  return page.request[method](`/api/v1${path}`, { data, headers: { 'X-CSRF-Token': await csrf(page) } });
}

export async function pdf(text: string) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text);
  return Buffer.from(await doc.save());
}

/** A new applicant (complete profile) submits a CRB application at Washington through the API – the screens are covered by phase 3. */
export async function submittedApplication(page: Page) {
  const email = `e2e.p4.${Date.now()}.${Math.floor(Math.random() * 1e4)}@example.test`;
  // API-only setup: no page load, so no app request can rotate the CSRF cookie meanwhile
  const reg = await call(page, 'post', '/auth/register', {
    firstName: 'Kavya',
    surname: 'Iyer',
    email,
    mobileCountry: 'US',
    mobile: '2025550143',
    dob: '14-08-1991',
    passportNo: `K${String(Date.now()).slice(-8)}`,
    nationality: 'INDIA',
    password: 'Applicant@123',
    confirmPassword: 'Applicant@123',
    acceptTerms: true,
    ...CAPTCHA,
  });
  expect(reg.status(), await reg.text()).toBe(201);
  const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(email)}`)).json()) as { body: string }[];
  await call(page, 'post', '/auth/activate', { email, code: mails[0].body.match(/\b(\d{6})\b/)![1] });
  await call(page, 'post', '/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });
  await call(page, 'put', '/profile/passport', { passportIssueDate: '10-01-2020', passportIssuePlace: 'Chennai', passportExpiryDate: '09-01-2030' });
  await call(page, 'put', '/profile/personal', { gender: 'Female', placeOfBirth: 'Chennai', countryOfBirth: 'India', occupation: 'Architect', fatherName: 'Suresh Iyer', motherName: 'Uma Iyer', maritalStatus: 'Married', spouseName: 'Rohan Rao' });
  await call(page, 'put', '/profile/contact', {
    mobileCountry: 'US',
    mobile: '2025550143',
    altMobile: '',
    currentAddress: { line1: '2200 Wisconsin Ave NW', line2: '', city: 'Washington', state: 'DC', postalCode: '20007', country: 'United States' },
    permanentAddressIndia: { line1: '8 Beach Road', line2: '', city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', pin: '600001' },
  });

  const countries = (await (await page.request.get('/api/v1/countries')).json()) as { id: string; iso2: string }[];
  const us = countries.find((c) => c.iso2 === 'US')!;
  const missions = (await (await page.request.get(`/api/v1/countries/${us.id}/missions`)).json()) as { id: string; code: string }[];
  const was = missions.find((m) => m.code === 'WAS')!;
  const services = (await (await page.request.get(`/api/v1/missions/${was.id}/services`)).json()) as { missionServiceId: string; code: string }[];
  const crb = services.find((s) => s.code === 'CRB')!;

  const form = {
    childFirstName: 'Diya',
    childSurname: 'Rao',
    childDob: '02-11-2026',
    childPlaceOfBirth: 'Washington DC',
    childGender: 'Female',
    childCountryOfBirth: 'United States',
    childNationality: 'India',
    mhaRegistrationNo: 'MHA/2026-5678',
    fatherName: 'Rohan Rao',
    fatherRankProfession: 'Engineer',
    fatherNationality: 'India',
    fatherPassportNo: 'Z7654321',
    fatherPassportIssueDate: '11-03-2019',
    fatherPassportIssuePlace: 'Bengaluru',
    fatherPassportExpiryDate: '10-03-2029',
    motherName: 'Kavya Iyer',
    motherNationality: 'India',
    motherPassportNo: 'Y1234567',
    motherPassportIssueDate: '05-06-2020',
    motherPassportIssuePlace: 'Chennai',
    motherPassportExpiryDate: '04-06-2030',
    presentAddress: '2200 Wisconsin Ave NW, Washington DC 20007',
    permanentAddressIndia: '8 Beach Road, Chennai, Tamil Nadu 600001',
  };
  const draft = (await (await call(page, 'post', '/applications', { missionServiceId: crb.missionServiceId, formData: form })).json()) as { id: string; applicationNo: string };
  const detail = (await (await page.request.get(`/api/v1/applications/${draft.id}`)).json()) as { requirements: { id: string; mandatory: boolean; name: string }[] };
  for (const r of detail.requirements.filter((x) => x.mandatory)) {
    const up = await page.request.post(`/api/v1/applications/${draft.id}/documents`, {
      headers: { 'X-CSRF-Token': await csrf(page) },
      multipart: { requirementId: r.id, file: { name: `${r.name}.pdf`, mimeType: 'application/pdf', buffer: await pdf(r.name) } },
    });
    expect(up.status(), r.name).toBe(201);
  }
  expect((await call(page, 'post', `/applications/${draft.id}/submit`, { declaration: true })).status()).toBe(200);
  return { ...draft, email };
}

/** Logs in (new context) as whichever Washington officer the application was assigned to. */
export async function officerFor(browser: Browser, applicationNo: string) {
  for (const email of OFFICERS) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    expect((await call(page, 'post', '/auth/login', { email, password: 'Officer@123', ...CAPTCHA })).status()).toBe(200);
    const q = (await (await page.request.get(`/api/v1/officer/applications?tab=all&q=${encodeURIComponent(applicationNo)}`)).json()) as { total: number };
    if (q.total === 1) return page;
    await ctx.close();
  }
  throw new Error(`No Washington officer has ${applicationNo}`);
}

export async function openReview(officer: Page, applicationNo: string) {
  await officer.goto(`/officer/applications?tab=new&q=${encodeURIComponent(applicationNo)}`);
  await officer.getByRole('link', { name: `Open ${applicationNo}` }).click();
  await expect(officer.getByRole('heading', { level: 1, name: applicationNo })).toBeVisible();
  await expect(officer.getByText('Under scrutiny').first()).toBeVisible();
}

/** A submitted application approved by its officer (API only); returns the applicant page's app and the officer page. */
export async function approvedApplication(page: Page, browser: Browser) {
  const app = await submittedApplication(page);
  const officer = await officerFor(browser, app.applicationNo);
  await officer.request.get(`/api/v1/officer/applications/${app.id}`);
  expect((await call(officer, 'post', `/officer/applications/${app.id}/approve`, {})).status()).toBe(200);
  return { app, officer };
}
