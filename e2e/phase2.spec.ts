import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Demo script step 6 (PRD §13) and the applicant dashboard. Needs the local test captcha (CAPTCHA_TEST_BYPASS). */
const CAPTCHA = { captchaId: '00000000-0000-4000-8000-000000000000', captchaAnswer: 'TESTPASS' };

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

/** API calls with the page's cookies and CSRF header, like the web app. */
async function apiPost(page: Page, path: string, data: object) {
  await page.request.get('/api/v1/auth/csrf');
  const csrf = (await page.context().cookies()).find((c) => c.name === 'eseva_csrf')?.value ?? '';
  return page.request.post(`/api/v1${path}`, { data, headers: { 'X-CSRF-Token': csrf } });
}

async function newLoggedInApplicant(page: Page) {
  const email = `e2e.p2.${Date.now()}.${Math.floor(Math.random() * 1e4)}@example.test`;
  await page.goto('/');
  const reg = await apiPost(page, '/auth/register', {
    firstName: 'Kiran',
    surname: 'Rao',
    email,
    mobileCountry: 'US',
    mobile: '2025550143',
    dob: '05-06-1988',
    passportNo: `P${String(Date.now()).slice(-8)}`,
    nationality: 'INDIA',
    password: 'Applicant@123',
    confirmPassword: 'Applicant@123',
    acceptTerms: true,
    ...CAPTCHA,
  });
  expect(reg.status()).toBe(201);
  const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(email)}`)).json()) as { body: string }[];
  const code = mails[0].body.match(/\b(\d{6})\b/)![1];
  expect((await apiPost(page, '/auth/activate', { email, code })).status()).toBe(200);
  expect((await apiPost(page, '/auth/login', { email, password: 'Applicant@123', ...CAPTCHA })).status()).toBe(200);
}

test.describe.configure({ mode: 'serial' });

test('6. Complete profile (3 steps) → dashboard empty state', async ({ page }) => {
  await newLoggedInApplicant(page);
  await page.goto('/dashboard');
  // Incomplete profile always goes to Complete your profile [BR-A2-01]
  await expect(page).toHaveURL(/\/profile\/complete/);
  await expect(page.getByRole('heading', { name: 'Step 1 of 4: Passport details' })).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Step 1 – an expiry before the issue date is refused
  await page.getByLabel('Issue date').fill('11-03-2019');
  await page.getByLabel('Expiry date').fill('01-01-2019');
  await page.getByLabel('Place of issue').fill('New Delhi');
  await page.getByRole('button', { name: 'Save & continue' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'There is a problem' })).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('Expiry date must be after the issue date');
  await page.getByLabel('Expiry date').fill('10-03-2029');
  await page.getByRole('button', { name: 'Save & continue' }).click();

  // Step 2 – spouse name appears only when Married
  await expect(page.getByRole('heading', { name: 'Step 2 of 4: Personal details' })).toBeVisible();
  await page.getByLabel('Gender').selectOption('Male');
  await page.getByLabel('Occupation').fill('Engineer');
  await page.getByLabel('Place of birth').fill('Hyderabad');
  await page.getByLabel('Father’s full name').fill('Suresh Rao');
  await page.getByLabel('Mother’s full name').fill('Lakshmi Rao');
  await expect(page.getByLabel('Spouse’s full name')).toHaveCount(0);
  await page.getByLabel('Marital status').selectOption('Married');
  await page.getByLabel('Spouse’s full name').fill('Divya Rao');
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Save & continue' }).click();

  // Step 3 – "22 22" style addresses are refused
  await expect(page.getByRole('heading', { name: 'Step 3 of 4: Contact & address' })).toBeVisible();
  const current = page.getByRole('group', { name: 'Current address abroad' });
  const india = page.getByRole('group', { name: 'Permanent address in India' });
  await current.getByLabel('Address line 1').fill('22 22');
  await current.getByLabel('City').fill('Washington');
  await current.getByLabel('Postal code').fill('20006');
  await india.getByLabel('Address line 1').fill('4 Banjara Hills Road');
  await india.getByLabel('City / Town').fill('Hyderabad');
  await india.getByLabel('District').fill('Hyderabad');
  await india.getByLabel('State / Union Territory').selectOption('Telangana');
  await india.getByLabel('PIN code').fill('500034');
  await page.getByRole('button', { name: 'Save & continue' }).click();
  await expect(page.getByRole('alert')).toContainText('Address must contain letters');
  await current.getByLabel('Address line 1').fill('1600 K Street NW');
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Save & continue' }).click();

  // Review → dashboard empty state
  await expect(page.getByRole('heading', { name: 'Step 4 of 4: Review' })).toBeVisible();
  await expect(page.getByText('Married – Divya Rao')).toBeVisible();
  await page.getByRole('button', { name: 'Go to dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Kiran');
  await expect(page.getByRole('heading', { name: 'Start your first application' })).toBeVisible();
  await expect(page.getByText('Nothing needs your attention right now.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Application summary' })).toHaveCount(0);
  expect(await axe(page)).toEqual([]);

  // My Profile: edit one section [BR-A2-04]
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Edit personal details' }).click();
  await page.getByLabel('Occupation').fill('Architect');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Your profile has been updated.')).toBeVisible();
  await expect(page.getByText('Architect')).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test('demo applicant dashboard matches the approved design', async ({ page, isMobile }) => {
  await page.goto('/');
  expect((await apiPost(page, '/auth/login', { email: 'applicant.demo@mea.test', password: 'Applicant@123', ...CAPTCHA })).status()).toBe(200);
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening), Bharat$/);
  const cards = page.getByRole('region', { name: 'Application summary' });
  await expect(cards.getByRole('link', { name: /Total Applications\s*6/ })).toBeVisible();
  await expect(cards.getByRole('link', { name: /Under Process\s*2/ })).toBeVisible();
  await expect(cards.getByRole('link', { name: /Objected ACTION NEEDED\s*1/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Respond to objection on WAS/CRB/2026/000124' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Book appointment for WAS/CRD/2026/000098' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Application journey · WAS/CRB/2026/000124' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mission notices' })).toBeVisible();
  await expect(page.getByText('Holiday closure')).toBeVisible();
  await expect(page.getByRole('table', { name: /most recent applications/ }).getByRole('row')).toHaveCount(5);
  expect(await axe(page)).toEqual([]);

  for (const route of ['/login-history', '/notices', '/help-faqs', '/profile']) {
    await page.goto(route);
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await axe(page), route).toEqual([]);
  }
  if (!isMobile) {
    await page.goto('/login-history');
    await expect(page.getByRole('cell', { name: 'Successful' }).first()).toBeVisible();
  }
});
