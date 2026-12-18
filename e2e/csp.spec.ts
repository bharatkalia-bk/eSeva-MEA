import { expect, test, type Page } from '@playwright/test';
import { approvedApplication } from './helpers';

/**
 * Content-Security-Policy smoke test (PRD §12 Security). Meaningful against the production build served with
 * Vercel's headers: `node scripts/serve-dist.mjs` then `E2E_BASE_URL=http://localhost:4173 npx playwright test e2e/csp.spec.ts`.
 * On the dev server there is no page CSP, so it only checks that pages load without script errors.
 */
function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  return problems;
}

test('public pages load with no CSP violations and no third-party requests', async ({ page }) => {
  const problems = watch(page);
  const external: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url());
  });
  for (const path of ['/', '/login', '/register', '/track', '/help', '/verify/unknown-receipt-code-000', '/styleguide']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  }
  // Captcha image, audio and the Hindi font
  await page.goto('/login');
  await expect(page.getByRole('img', { name: /Captcha image/ })).toBeVisible();
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
  });
  expect(fonts.some((f) => f.includes('Noto Sans'))).toBe(true);
  expect(external).toEqual([]);
  expect(problems).toEqual([]);
});

test('signed-in screens (PDF viewer, booking, receipt download) work under the CSP', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  const { app, officer } = await approvedApplication(page, browser);
  const officerProblems = watch(officer);

  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto(`/applications/${app.id}`);
  await page.getByRole('tab', { name: 'Documents' }).click();
  await page.getByRole('button', { name: /^View / }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto(`/applications/${app.id}/book`);
  await expect(page.getByRole('table').first()).toBeVisible();
  await page.goto('/receipts');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: /receipt for / }).first().click();
  await download;

  // Officer review: pdf.js viewer with its worker
  await officer.goto(`/officer/applications/${app.id}`);
  await expect(officer.getByRole('img', { name: /page 1 of 1/ })).toBeVisible();
  await officer.getByRole('button', { name: 'Zoom in' }).click();
  await officer.goto('/officer/dashboard');
  await expect(officer.getByRole('heading', { level: 1 })).toBeVisible();

  expect(problems).toEqual([]);
  expect(officerProblems).toEqual([]);
  await officer.context().close();
});
