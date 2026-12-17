import { expect, test } from '@playwright/test';
import { axe, call, officerFor, pdf, submittedApplication } from './helpers';

/** Demo script steps 17–21 (PRD §13): respond to an objection, resubmit, officer compares and approves. */

test.describe.configure({ mode: 'serial' });

test('17–21. Respond to objection, resubmit, officer sees version 2 with the replaced document, approves', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const app = await submittedApplication(page);
  const officer = await officerFor(browser, app.applicationNo);
  await officer.request.get(`/api/v1/officer/applications/${app.id}`); // open → Under scrutiny
  const raised = await call(officer, 'post', `/officer/applications/${app.id}/objection`, { remarks: 'Passport copy not clear', flaggedDocuments: ['MOTHER_PASSPORT'] });
  expect(raised.status()).toBe(200);

  // 17. Dashboard: Objected card with ACTION NEEDED, Respond in Action required
  await page.goto('/dashboard');
  await expect(page.getByRole('link', { name: /Objected\s*ACTION NEEDED/ })).toContainText('1');
  await page.getByRole('link', { name: `Respond to objection on ${app.applicationNo}` }).click();

  // 18. Objection panel, flagged document, nothing changed yet → resubmit blocked
  await expect(page.getByRole('heading', { level: 1, name: 'Respond to objection' })).toBeVisible();
  await expect(page.getByText(/Objection raised on .* by the consular officer/)).toBeVisible();
  await expect(page.getByText('“Passport copy not clear”')).toBeVisible();
  await expect(page.getByText("Mother's passport (document)")).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.goto(`/applications/${app.id}/respond?step=4`);
  await expect(page.getByRole('button', { name: `Resubmit to Mission: ${app.applicationNo}` })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('note').filter({ hasText: 'You haven’t changed anything since the objection.' })).toBeVisible();

  // 19. Replace Mother's passport → review → declaration → resubmit
  await page.getByRole('button', { name: '← Back to documents' }).click();
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: "Mother's passport", exact: true }) });
  await expect(card.getByText('⚠ The officer asked you to replace this document')).toBeVisible();
  await expect(card.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  await card.locator('input[type=file]').setInputFiles({ name: 'mother-passport-clear.pdf', mimeType: 'application/pdf', buffer: await pdf('Clear copy') });
  await expect(card.getByText('New file – sent to the Mission when you resubmit')).toBeVisible();
  await expect(card.getByRole('button', { name: /Undo replacement/ })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Continue to review' }).click();
  await expect(page.getByText("Mother's passport: replaced with mother-passport-clear.pdf")).toBeVisible();
  const resubmit = page.getByRole('button', { name: `Resubmit to Mission: ${app.applicationNo}` });
  await resubmit.click();
  await expect(page.getByText('Tick the declaration to resubmit.').first()).toBeVisible();
  await page.getByRole('checkbox', { name: /I declare that the corrected information/ }).check();
  expect(await axe(page)).toEqual([]);
  await resubmit.click();
  await page.getByRole('dialog', { name: 'Resubmit to the Mission?' }).getByRole('button', { name: 'Resubmit' }).click();
  await expect(page).toHaveURL(new RegExp(`/applications/${app.id}$`));
  await expect(page.getByText('Resubmitted').first()).toBeVisible();
  const timeline = page.getByRole('list').filter({ hasText: 'Objection raised' });
  await expect(timeline).toContainText('Resubmitted');

  // 20. Officer: Resubmitted card highlighted, version 2 of 2, Replaced tag, compare toggle
  await officer.goto('/officer/dashboard');
  await expect(officer.getByRole('link', { name: /Resubmitted\s*ACTION NEEDED/ })).toBeVisible();
  await officer.goto(`/officer/applications?tab=resubmitted&q=${encodeURIComponent(app.applicationNo)}`);
  await officer.getByRole('link', { name: `Open ${app.applicationNo}` }).click();
  await expect(officer.getByText('Version 2 of 2')).toBeVisible();
  await expect(officer.getByText(/0 fields changed since version 1/)).toBeVisible();
  await officer.getByRole('checkbox', { name: 'Compare with previous version' }).check();
  await officer.getByRole('tab', { name: /Documents/ }).click();
  const offCard = officer.getByRole('listitem').filter({ hasText: "Mother's passport" });
  await expect(offCard.getByText('Replaced', { exact: true })).toBeVisible();
  await expect(offCard).toContainText('mother-passport-clear.pdf');
  await expect(officer.getByText('Unchanged', { exact: true })).toHaveCount(9);
  expect(await axe(officer)).toEqual([]);

  // 21. Approve → receipt emailed with PDF
  await officer.getByRole('button', { name: 'Approve' }).click();
  await officer.getByRole('dialog', { name: 'Approve application' }).getByRole('button', { name: 'Approve' }).click();
  await officer.getByRole('button', { name: 'Yes, approve' }).click();
  await expect(officer.getByText(`${app.applicationNo}: Application approved – acknowledgement receipt emailed.`)).toBeVisible();
  const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(app.email)}`)).json()) as { subject: string }[];
  expect(mails.some((m) => /resubmitted/i.test(m.subject))).toBe(true);
  expect(mails.some((m) => /approved/i.test(m.subject))).toBe(true);
  await page.goto(`/applications/${app.id}`);
  await expect(page.getByText(/Approved\. Your acknowledgement receipt/)).toBeVisible();
  await officer.context().close();
});

test('A form correction is shown as old → new on review and to the officer', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const app = await submittedApplication(page);
  const officer = await officerFor(browser, app.applicationNo);
  await officer.request.get(`/api/v1/officer/applications/${app.id}`);
  expect((await call(officer, 'post', `/officer/applications/${app.id}/objection`, { remarks: 'MHA registration number does not match', flaggedFields: ['mhaRegistrationNo'] })).status()).toBe(200);

  await page.goto(`/applications/${app.id}/respond`);
  const field = page.locator('#f-mhaRegistrationNo');
  await expect(page.getByText('⚠ The officer asked you to correct this')).toBeVisible();
  await field.fill('MHA/2026-9999');
  await page.getByRole('button', { name: 'Save & continue' }).click();
  await expect(page.getByRole('heading', { name: 'Step 2 of 3: Documents' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue to review' }).click();
  await expect(page.getByText(/MHA registration number:\s*MHA\/2026-5678\s*→?\s*changed to\s*MHA\/2026-9999/)).toBeVisible();
  await page.getByRole('checkbox', { name: /I declare that the corrected information/ }).check();
  await page.getByRole('button', { name: `Resubmit to Mission: ${app.applicationNo}` }).click();
  await page.getByRole('dialog', { name: 'Resubmit to the Mission?' }).getByRole('button', { name: 'Resubmit' }).click();
  await expect(page).toHaveURL(new RegExp(`/applications/${app.id}$`));

  await officer.goto(`/officer/applications?tab=resubmitted&q=${encodeURIComponent(app.applicationNo)}`);
  await officer.getByRole('link', { name: `Open ${app.applicationNo}` }).click();
  await expect(officer.getByText(/1 field changed since version 1/)).toBeVisible();
  await expect(officer.getByText('Changed', { exact: true })).toBeVisible();
  await officer.getByRole('checkbox', { name: 'Compare with previous version' }).check();
  await expect(officer.getByLabel('Previous: MHA/2026-5678')).toBeVisible();
  await expect(officer.getByLabel('Now: MHA/2026-9999')).toBeVisible();
  await officer.context().close();
});
