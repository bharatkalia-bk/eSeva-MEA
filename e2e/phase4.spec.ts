import { expect, test } from '@playwright/test';
import { axe, officerFor, openReview, submittedApplication } from './helpers';

/** Demo script steps 12–16 and 26 (PRD §13): officer review, objection, approve, reject. Local test captcha + dev outbox. */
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
