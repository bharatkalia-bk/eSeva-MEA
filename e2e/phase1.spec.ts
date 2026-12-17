import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Demo script steps 1–5 (PRD §13) and Phase 1 accessibility.
 * Needs the API with CAPTCHA_TEST_BYPASS=TESTPASS and the dev outbox enabled (local .env).
 */
const CAPTCHA = 'TESTPASS';

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

async function latestCode(page: Page, email: string) {
  for (let i = 0; i < 20; i++) {
    const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(email)}`)).json()) as { event: string; body: string }[];
    const m = mails.find((x) => x.event === 'ACTIVATION_CODE');
    const code = m?.body.match(/\b(\d{6})\b/)?.[1];
    if (code) return code;
    await page.waitForTimeout(250);
  }
  throw new Error('No activation email');
}

async function fillCaptcha(page: Page) {
  await expect(page.getByAltText(/Captcha image/)).toBeVisible();
  await page.getByLabel('Enter the characters shown in the image').fill(CAPTCHA);
}

test.describe.configure({ mode: 'serial' });

test('1. Landing: Find your Mission → Washington shows 3 services', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Consular services at Indian Missions abroad, online');
  await expect(page.getByRole('link', { name: 'Register as a new user' })).toBeVisible();
  const country = page.getByRole('combobox', { name: 'Country' });
  await country.click();
  await country.pressSequentially('united st');
  await page.getByRole('option', { name: /United States of America/ }).waitFor();
  await country.press('Enter');
  const mission = page.getByRole('combobox', { name: 'City / Mission' });
  await mission.click();
  await mission.pressSequentially('wash');
  await page.getByRole('option', { name: /Washington/ }).waitFor();
  await mission.press('Enter');
  await expect(page.getByRole('heading', { name: 'Embassy of India, Washington' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Apply for this service ?: .* at Embassy of India, Washington$/ })).toHaveCount(3);
  expect(await axe(page)).toEqual([]);
});

test('2–5. Register → activation email → activate → log in → Complete your profile', async ({ page, isMobile }) => {
  const email = `e2e.${Date.now()}@example.test`;
  const passport = `E${String(Date.now()).slice(-8)}`;

  await page.goto('/register');
  await expect(page.getByAltText(/Captcha image/)).toBeVisible();
  // Submitting empty shows a focused error summary
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'There is a problem' })).toBeFocused();
  expect(await axe(page)).toEqual([]);

  await page.getByLabel('First name').fill('Asha');
  await page.getByLabel('Surname').fill('Verma');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Country code').selectOption('US');
  await page.getByLabel('Mobile number').fill('2025550143');
  await page.getByLabel('Date of birth').fill('12-04-1990');
  await page.getByLabel('Passport number').fill(passport);
  await page.locator('#f-password').fill('Applicant@123');
  await page.locator('#f-confirmPassword').fill('Applicant@123');
  await fillCaptcha(page);
  await page.getByRole('checkbox', { name: /I agree to the Terms of Use/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();

  // 3. Activation page with the email pre-filled
  await expect(page).toHaveURL(/\/activate\?email=/);
  await expect(page.getByRole('heading', { name: 'Activate your account' })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  const code = await latestCode(page, email);

  // 4. Paste the code into the 6 boxes
  await page.getByLabel('Digit 1 of 6').focus();
  await page.keyboard.insertText(code);
  await expect(page.getByLabel('Digit 6 of 6')).toHaveValue(code[5]);
  await page.getByRole('button', { name: 'Activate', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?activated=1/);
  await expect(page.getByText('Account activated. Please log in.')).toBeVisible();

  // 5. Log in → Complete your profile
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await page.locator('#f-password').fill('Applicant@123');
  await fillCaptcha(page);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/profile\/complete/);
  await expect(page.getByRole('heading', { name: 'Complete your profile' })).toBeVisible();
  await expect(page.getByText('Asha Verma')).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Logout ends the session; protected pages redirect to login
  if (isMobile) await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login\?loggedOut=1/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test('login: wrong password message and remaining attempts', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('applicant.demo@mea.test');
  for (let i = 1; i <= 3; i++) {
    await page.locator('#f-password').fill('Wrong@1234');
    await fillCaptcha(page);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'There is a problem' })).toBeVisible();
  }
  await expect(page.getByRole('alert')).toContainText('2 attempts left');
  // Reset the counter for other tests with a correct login
  await page.locator('#f-password').fill('Applicant@123');
  await fillCaptcha(page);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bharat');
});

test('forgot password page gives the same answer for any email', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(`nobody.${Date.now()}@example.test`);
  await fillCaptcha(page);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'If this email is registered' })).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test('public tracker shows only status and Mission', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Same form on mobile');
  await page.goto('/');
  await page.getByLabel('Application number').fill('WAS/CRB/2026/000124');
  await page.getByLabel('Applicant date of birth').fill('12-04-1990');
  await page.getByLabel('Enter the characters shown in the image').fill(CAPTCHA);
  await page.getByRole('button', { name: 'Track' }).click();
  await expect(page.getByText('Mission: Embassy of India, Washington')).toBeVisible();
  await expect(page.getByText('! Objection raised')).toBeVisible();
});

for (const route of ['/login', '/forgot-password', '/reset-password?token=abcdefghijklmnopqrstuvwxyz', '/activate', '/dev/outbox']) {
  test(`${route} has no serious or critical axe violations`, async ({ page }) => {
    await page.goto(route);
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await axe(page)).toEqual([]);
  });
}
