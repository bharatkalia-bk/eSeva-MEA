import { expect, test, type Browser, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PDFDocument } from 'pdf-lib';

/** Demo script steps 12–16 and 26 (PRD §13): officer review, objection, approve, reject. Local test captcha + dev outbox. */
const CAPTCHA = { captchaId: '00000000-0000-4000-8000-000000000000', captchaAnswer: 'TESTPASS' };
const OFFICERS = ['officer.was1@mea.test', 'officer.was2@mea.test'];

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

async function csrf(page: Page) {
  await page.request.get('/api/v1/auth/csrf');
  return (await page.context().cookies()).find((c) => c.name === 'eseva_csrf')?.value ?? '';
}

async function call(page: Page, method: 'post' | 'put', path: string, data: object) {
  return page.request[method](`/api/v1${path}`, { data, headers: { 'X-CSRF-Token': await csrf(page) } });
}

async function pdf(text: string) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text);
  return Buffer.from(await doc.save());
}

/** A new applicant (complete profile) submits a CRB application at Washington through the API – the screens are covered by phase 3. */
async function submittedApplication(page: Page) {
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
async function officerFor(browser: Browser, applicationNo: string) {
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

async function openReview(officer: Page, applicationNo: string) {
  await officer.goto(`/officer/applications?tab=new&q=${encodeURIComponent(applicationNo)}`);
  await officer.getByRole('link', { name: `Open ${applicationNo}` }).click();
  await expect(officer.getByRole('heading', { level: 1, name: applicationNo })).toBeVisible();
  await expect(officer.getByText('Under scrutiny').first()).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test('12–16. Officer dashboard, queue, review with viewer, raise objection; applicant sees public remarks only', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const app = await submittedApplication(page);
  const officer = await officerFor(browser, app.applicationNo);

  // 12. Dashboard: cards and My queue
  await officer.goto('/officer/dashboard');
  await expect(officer.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  await expect(officer.getByText(/Embassy of India, Washington · local time/)).toBeVisible();
  await expect(officer.getByRole('link', { name: /^New \d+/ })).toBeVisible();
  // My queue lists the 8 oldest pending (resubmitted first) – a brand-new one may be further down the full queue
  await expect(officer.getByRole('heading', { name: 'My queue' })).toBeVisible();
  await expect(officer.getByRole('table', { name: /Applications to work on next/ })).toBeVisible();
  expect(await axe(officer)).toEqual([]);

  // Queue: tabs, search, masked passport
  await officer.goto('/officer/applications');
  await expect(officer.getByRole('link', { name: /^New \d+/, exact: false })).toHaveAttribute('aria-current', 'page');
  await officer.getByRole('searchbox', { name: 'Search' }).fill(app.applicationNo);
  await officer.getByRole('button', { name: 'Search' }).click();
  await expect(officer.getByText('1 application', { exact: true })).toBeVisible();
  await expect(officer.getByText(/^\*+\d{4}$/)).toBeVisible();
  expect(await axe(officer)).toEqual([]);

  // 13. Open: becomes Under scrutiny; documents in the built-in viewer
  await officer.getByRole('link', { name: `Open ${app.applicationNo}` }).click();
  await expect(officer.getByRole('heading', { level: 1, name: app.applicationNo })).toBeVisible();
  await expect(officer.getByText('Under scrutiny').first()).toBeVisible();
  await expect(officer.getByRole('img', { name: /page 1 of 1/ })).toBeVisible();
  await officer.getByRole('tab', { name: /Documents/ }).click();
  await officer.getByRole('button', { name: "View Mother's passport" }).click();
  await expect(officer.getByRole('img', { name: /^Mother's passport, page 1 of 1/ })).toBeVisible();
  await officer.getByRole('button', { name: 'Zoom in' }).click();
  await expect(officer.getByText(/Page 1 of 1, \d+%/)).toBeAttached();
  expect(await axe(officer)).toEqual([]);

  // 14. Raise objection: standard remark, flag a document, internal remarks, confirm
  await officer.getByRole('button', { name: 'Raise objection' }).click();
  const dialog = officer.getByRole('dialog', { name: 'Raise objection' });
  await dialog.getByRole('button', { name: 'Send objection' }).click();
  await expect(dialog.getByText('Write at least 10 characters for the applicant')).toBeVisible();
  await dialog.getByLabel('Standard remarks').selectOption('Passport copy not clear');
  await expect(dialog.getByLabel(/Remarks to the applicant/)).toHaveValue('Passport copy not clear');
  await dialog.getByRole('checkbox', { name: "Mother's passport" }).check();
  await dialog.getByLabel(/Internal remarks/).fill('E2E-INTERNAL: verify with Washington consul');
  expect(await axe(officer)).toEqual([]);
  await dialog.getByRole('button', { name: 'Send objection' }).click();
  await officer.getByRole('button', { name: 'Yes, send objection' }).click();
  await expect(officer).toHaveURL(/\/officer\/applications\?tab=new/);
  await expect(officer.getByText(`${app.applicationNo}: Objection sent to the applicant.`)).toBeVisible();

  // 15. Decisions are blocked while it is with the applicant [BR-O3-06]
  await officer.goto(`/officer/applications?tab=with-applicant&q=${encodeURIComponent(app.applicationNo)}`);
  await officer.getByRole('link', { name: `Open ${app.applicationNo}` }).click();
  await expect(officer.getByRole('button', { name: 'Approve' })).toHaveAttribute('aria-disabled', 'true');
  await expect(officer.getByText('Decision unavailable: Waiting for the applicant’s response')).toBeVisible();
  await officer.getByRole('tab', { name: 'History' }).click();
  await expect(officer.getByText('E2E-INTERNAL: verify with Washington consul')).toBeVisible();

  // 16. Applicant: objection banner with the public remark only, Objected card
  await page.goto('/dashboard');
  await expect(page.getByRole('link', { name: /Objected\s*ACTION NEEDED/ })).toContainText('1');
  await page.goto(`/applications/${app.id}`);
  await expect(page.getByText('“Passport copy not clear”').first()).toBeVisible();
  await expect(page.getByText('E2E-INTERNAL')).toHaveCount(0);
  const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(app.email)}`)).json()) as { subject: string; body: string }[];
  const objectionMail = mails.find((m) => m.body.includes('Passport copy not clear'))!;
  expect(objectionMail.body).not.toContain('E2E-INTERNAL');
  await officer.context().close();
});

test('Approve: acknowledgement receipt with QR; public verify page shows a masked name', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const app = await submittedApplication(page);
  const officer = await officerFor(browser, app.applicationNo);
  await openReview(officer, app.applicationNo);
  await officer.getByRole('button', { name: 'Approve' }).click();
  const dialog = officer.getByRole('dialog', { name: 'Approve application' });
  await dialog.getByLabel(/Remarks to the applicant/).fill('All documents verified.');
  await dialog.getByRole('button', { name: 'Approve' }).click();
  await officer.getByRole('button', { name: 'Yes, approve' }).click();
  await expect(officer.getByText(`${app.applicationNo}: Application approved – acknowledgement receipt emailed.`)).toBeVisible();

  await page.goto(`/applications/${app.id}`);
  await expect(page.getByText(/Approved\. Your acknowledgement receipt/)).toBeVisible();
  await page.getByRole('tab', { name: 'Receipts' }).click();
  const download = page.getByRole('link', { name: /Download \(PDF\)/ });
  await expect(download).toBeVisible();
  const pdfRes = await page.request.get((await download.getAttribute('href'))!);
  expect((await pdfRes.body()).subarray(0, 5).toString()).toBe('%PDF-');
  expect(await axe(page)).toEqual([]);

  const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(app.email)}`)).json()) as { subject: string }[];
  expect(mails.some((m) => /approved/i.test(m.subject))).toBe(true);

  // QR target page is public; an unknown code says so (valid codes are covered by the API tests)
  const anon = await (await browser.newContext()).newPage();
  await anon.goto('/verify/unknown-receipt-code-000');
  await expect(anon.getByRole('heading', { level: 1, name: 'Verify receipt' })).toBeVisible();
  await expect(anon.getByText('This receipt could not be found.')).toBeVisible();
  expect(await axe(anon)).toEqual([]);
  await officer.context().close();
  await anon.context().close();
});

test('26. Reject with reason and remarks; final for both sides', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const app = await submittedApplication(page);
  const officer = await officerFor(browser, app.applicationNo);
  await openReview(officer, app.applicationNo);
  await officer.getByRole('button', { name: 'Reject' }).click();
  const dialog = officer.getByRole('dialog', { name: 'Reject application' });
  await expect(dialog.getByText('Rejection is final. The applicant must submit a fresh application.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Reject application' }).click();
  await expect(dialog.getByText('Choose a reason').last()).toBeVisible();
  await dialog.getByLabel(/Rejection reason/).selectOption({ label: 'Duplicate application' });
  await dialog.getByLabel(/Remarks to the applicant/).fill('This child is already registered under an earlier application.');
  expect(await axe(officer)).toEqual([]);
  await dialog.getByRole('button', { name: 'Reject application' }).click();
  await officer.getByRole('button', { name: 'Yes, reject application' }).click();
  await expect(officer.getByText(`${app.applicationNo}: Application rejected.`)).toBeVisible();

  await page.goto(`/applications/${app.id}`);
  await expect(page.getByText('Your application was rejected.')).toBeVisible();
  await expect(page.getByText(/Duplicate application: This child is already registered/).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Apply again' })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await officer.context().close();
});
