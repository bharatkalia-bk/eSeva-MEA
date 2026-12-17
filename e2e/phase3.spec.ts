import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PDFDocument } from 'pdf-lib';

/** Demo script steps 7–11 (PRD §13). Needs the local test captcha (CAPTCHA_TEST_BYPASS) and dev outbox. */
const CAPTCHA = { captchaId: '00000000-0000-4000-8000-000000000000', captchaAnswer: 'TESTPASS' };

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

async function call(page: Page, method: 'post' | 'put', path: string, data: object) {
  await page.request.get('/api/v1/auth/csrf');
  const csrf = (await page.context().cookies()).find((c) => c.name === 'eseva_csrf')?.value ?? '';
  return page.request[method](`/api/v1${path}`, { data, headers: { 'X-CSRF-Token': csrf } });
}

/** New applicant with a complete profile, logged in (steps 2–6 are covered by phase 1–2 tests). */
async function readyApplicant(page: Page) {
  const email = `e2e.p3.${Date.now()}.${Math.floor(Math.random() * 1e4)}@example.test`;
  // API-only setup: no page load, so no app request can rotate the CSRF cookie meanwhile
  expect(
    (
      await call(page, 'post', '/auth/register', {
        firstName: 'Meera',
        surname: 'Nair',
        email,
        mobileCountry: 'US',
        mobile: '2025550143',
        dob: '14-08-1991',
        passportNo: `N${String(Date.now()).slice(-8)}`,
        nationality: 'INDIA',
        password: 'Applicant@123',
        confirmPassword: 'Applicant@123',
        acceptTerms: true,
        ...CAPTCHA,
      })
    ).status(),
  ).toBe(201);
  const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(email)}`)).json()) as { body: string }[];
  await call(page, 'post', '/auth/activate', { email, code: mails[0].body.match(/\b(\d{6})\b/)![1] });
  await call(page, 'post', '/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });
  await call(page, 'put', '/profile/passport', { passportIssueDate: '10-01-2020', passportIssuePlace: 'Kochi', passportExpiryDate: '09-01-2030' });
  await call(page, 'put', '/profile/personal', { gender: 'Female', placeOfBirth: 'Kochi', countryOfBirth: 'India', occupation: 'Doctor', fatherName: 'Raman Nair', motherName: 'Lata Nair', maritalStatus: 'Married', spouseName: 'Arjun Menon' });
  await call(page, 'put', '/profile/contact', {
    mobileCountry: 'US',
    mobile: '2025550143',
    altMobile: '',
    currentAddress: { line1: '2200 Wisconsin Ave NW', line2: '', city: 'Washington', state: 'DC', postalCode: '20007', country: 'United States' },
    permanentAddressIndia: { line1: '8 Marine Drive', line2: '', city: 'Kochi', district: 'Ernakulam', state: 'Kerala', pin: '682031' },
  });
  return email;
}

async function samplePdf(text: string) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text);
  return Buffer.from(await doc.save());
}

async function choose(page: Page, label: string, typed: string, option: RegExp) {
  const box = page.getByRole('combobox', { name: label });
  await box.click();
  await box.pressSequentially(typed);
  await page.getByRole('option', { name: option }).first().click();
}

test.describe.configure({ mode: 'serial' });

test('7–11. Apply for CRB at Washington, upload documents, submit, auto-assign', async ({ page }) => {
  test.setTimeout(120_000);
  const email = await readyApplicant(page);

  // 7. Step 1 – Mission & service with information panel
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Apply for a Service' }).first().click();
  await expect(page.getByRole('heading', { name: 'Step 1 of 5: Mission & service' })).toBeVisible();
  await choose(page, 'Country', 'united st', /United States of America/);
  await choose(page, 'Mission', 'wash', /Embassy of India, Washington/);
  await choose(page, 'Service', 'certificate of registration of birth', /^Certificate of Registration of Birth$/);
  await expect(page.getByText('USD 20, payable at the consulate after approval')).toBeVisible();
  await expect(page.getByText('Single-level: decided by the consular officer')).toBeVisible();
  await expect(page.getByText('Mandatory', { exact: true })).toHaveCount(10);
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Continue to form' }).click();

  // 8. Step 2 – "I am the mother" pre-fills, then the rest of the form
  await expect(page.getByRole('heading', { name: /Step 2 of 5: Application form/ })).toBeVisible();
  await page.getByRole('radio', { name: 'I am the mother' }).check();
  await expect(page.getByLabel(/Mother.s full name/)).toHaveValue('Meera Nair');
  await expect(page.locator('#f-motherPassportNo')).toHaveValue(/^N\d{8}$/);
  await page.getByLabel(/Child.s first name/).fill('Anika');
  await page.getByLabel(/Child.s surname/).fill('Menon');
  await page.locator('#f-childDob').fill('20-10-2026');
  await page.locator('#f-childPlaceOfBirth').fill('Washington DC');
  await page.locator('#f-childGender').selectOption('Female');
  await page.locator('#f-childCountryOfBirth').selectOption('United States');
  await page.locator('#f-childNationality').selectOption('India');
  await page.locator('#f-mhaRegistrationNo').fill('MHA/2026-77');
  await page.getByLabel(/Father.s full name/).fill('Arjun Menon');
  await page.locator('#f-fatherRankProfession').fill('Engineer');
  await page.locator('#f-fatherNationality').selectOption('India');
  await page.locator('#f-fatherPassportNo').fill('M7654321');
  await page.locator('#f-fatherPassportIssueDate').fill('01-02-2021');
  await page.locator('#f-fatherPassportIssuePlace').fill('Bengaluru');
  await page.locator('#f-fatherPassportExpiryDate').fill('31-01-2031');
  await expect(page.locator('#f-presentAddress')).not.toHaveValue('');
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Save & continue' }).click();

  // Application number shown (status SAVED)
  await expect(page.getByRole('heading', { name: 'Step 3 of 5: Documents' })).toBeVisible();
  const appNo = (await page.locator('text=/WAS\\/CRB\\/\\d{4}\\/\\d{6}/').first().textContent())!.match(/WAS\/CRB\/\d{4}\/\d{6}/)![0];
  await expect(page.getByText('0 of 10')).toBeVisible();

  // 9. Step 3 – a 3 MB file and a renamed .exe are refused, then 10 PDFs
  const cards = page.getByRole('list').filter({ has: page.getByRole('heading', { name: 'Birth certificate copy of child' }) }).getByRole('listitem');
  const first = cards.filter({ has: page.getByRole('heading', { name: 'Birth certificate copy of child' }) });
  await first.locator('input[type=file]').setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(3 * 1024 * 1024)]) });
  await expect(first.getByRole('alert')).toContainText('The limit is 2 MB');
  await first.locator('input[type=file]').setInputFiles({ name: 'setup.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ\x90\x00 not a pdf') });
  await expect(first.getByRole('alert')).toContainText('not a real');

  const names = await page.locator('h4').allTextContents();
  for (const name of names.slice(0, 10)) {
    const card = cards.filter({ has: page.getByRole('heading', { name, exact: true }) });
    await card.locator('input[type=file]').setInputFiles({ name: `${name}.v1.pdf`, mimeType: 'application/pdf', buffer: await samplePdf(name) });
    await expect(card.getByRole('button', { name: new RegExp(`^View ${name.replace(/[()]/g, '.')}`) })).toBeVisible();
  }
  await expect(page.getByText('10 of 10')).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Continue to review' }).click();

  // 10. Step 4 – review, declaration, confirm
  await expect(page.getByRole('heading', { name: 'Step 4 of 5: Review & declaration' })).toBeVisible();
  await expect(page.getByText('Fee: USD 20')).toBeVisible();
  await page.getByRole('button', { name: 'Submit to Mission' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'There is a problem' })).toBeFocused();
  await page.getByRole('checkbox', { name: /I declare that the information given is true/ }).check();
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Submit to Mission' }).click();
  const dialog = page.getByRole('dialog', { name: 'Submit to the Mission?' });
  await expect(dialog).toContainText(appNo);
  await dialog.getByRole('button', { name: 'Submit', exact: true }).click();

  // 11. Step 5 – success; status Assigned
  await expect(page.getByRole('heading', { name: 'Step 5 of 5: Submitted' })).toBeVisible();
  await expect(page.getByText('Application submitted')).toBeVisible();
  await expect(page.getByText('Assigned', { exact: true })).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Dashboard: Total 1, Under Process 1; recent table shows today and Assigned
  await page.getByRole('link', { name: 'Go to dashboard' }).click();
  const cardsRow = page.getByRole('region', { name: 'Application summary' });
  await expect(cardsRow.getByRole('link', { name: /Total Applications\s*1/ })).toBeVisible();
  await expect(cardsRow.getByRole('link', { name: /Under Process\s*1/ })).toBeVisible();
  const row = page.getByRole('row', { name: new RegExp(appNo) });
  await expect(row).toContainText('Assigned');
  await expect(row).toContainText(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }));

  // Emails: confirmation to applicant, assignment to officer
  const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(email)}`)).json()) as { event: string; subject: string }[];
  expect(mails.some((m) => m.event === 'SUBMITTED_APPLICANT' && m.subject.includes(appNo))).toBe(true);
  const all = (await (await page.request.get('/api/v1/dev/outbox')).json()) as { event: string; subject: string; to: string }[];
  // Any active Washington officer may be picked (round-robin by pending count)
  expect(all.some((m) => m.event === 'ASSIGNED_OFFICER' && m.subject.includes(appNo))).toBe(true);

  // My Applications and detail page
  await page.goto('/applications');
  await expect(page.getByRole('link', { name: /In progress\s*1/ })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByRole('link', { name: appNo, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(appNo);
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
  await page.getByRole('tab', { name: 'Documents' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Birth certificate copy of child');
  expect(await axe(page)).toEqual([]);
});
