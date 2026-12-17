import { expect, test } from '@playwright/test';
import { approvedApplication, axe } from './helpers';

/** Demo script steps 22–24 (PRD §13): book an appointment, receipt with QR, public verification. Step 25 (last seat) is an API test. */

test.describe.configure({ mode: 'serial' });

test('22–24. Book from the dashboard, receipt in Receipts & Downloads, QR verify, reschedule and cancel', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { app, officer } = await approvedApplication(page, browser);

  // 22. Action required shows Book appointment; calendar for 30 days with closed days; seats left in EST/EDT
  await page.goto('/dashboard');
  await page.getByRole('link', { name: `Book appointment for ${app.applicationNo}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Book appointment' })).toBeVisible();
  await expect(page.getByRole('table').first()).toBeVisible();
  await expect(page.getByRole('img', { name: /Closed/ }).first()).toBeVisible();
  const christmas = page.getByRole('img', { name: 'Friday 25 December 2026: Closed (Christmas)' });
  if ((await christmas.count()) > 0) await expect(christmas).toBeVisible();
  const slots = page.getByRole('list', { name: /^Times on / }).getByRole('button');
  await expect(slots.first()).toContainText(/09:30 – 10:00 E[SD]T/);
  await expect(slots.first()).toContainText(/seats? left|Full/);
  expect(await axe(page)).toEqual([]);

  // Choose another day, then a slot → confirmation panel
  await page.getByRole('button', { name: /seats$/ }).nth(2).click();
  await page.getByRole('list', { name: /^Times on / }).getByRole('button', { name: /10:00 – 10:30/ }).click();
  await expect(page.getByRole('heading', { name: '3. Confirm' })).toBeVisible();
  await expect(page.getByText('Bring originals of all uploaded documents and the fee.')).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Confirm booking' }).click();

  // 23. Booked: current appointment, receipt, status, email
  await expect(page.getByRole('heading', { level: 1, name: 'Your appointment' })).toBeVisible();
  await expect(page.getByText('Appointment booked').first()).toBeVisible();
  const when = (await page.getByRole('heading', { level: 2 }).first().textContent())!;
  expect(when).toMatch(/^\w{3}, \d{2} \w{3} \d{4}, 10:00 – 10:30 E[SD]T$/);
  await expect(page.getByRole('link', { name: /Download appointment receipt/ })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  const mails = (await (await page.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(app.email)}`)).json()) as { subject: string; body: string }[];
  const bookedMail = mails.find((m) => m.subject === `Appointment booked: ${app.applicationNo}`)!;
  expect(bookedMail.body).toContain(when);
  const verifyPath = new URL(bookedMail.body.match(/https?:\/\/\S+\/verify\/[\w-]+/)![0]).pathname;

  await page.goto('/receipts');
  await expect(page.getByRole('heading', { level: 1, name: 'Receipts & Downloads' })).toBeVisible();
  const group = page.getByRole('region', { name: new RegExp(app.applicationNo.replace(/\//g, '\\/')) });
  await expect(group.getByText('Appointment receipt', { exact: true })).toBeVisible();
  await expect(group.getByText('Acknowledgement receipt', { exact: true })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  const download = page.waitForEvent('download');
  await group.getByRole('link', { name: /appointment receipt for/ }).click();
  expect((await download).suggestedFilename()).toMatch(/^Appointment-WAS-CRB-2026-\d+\.pdf$/);

  await page.goto('/appointments');
  await expect(page.getByText(when)).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // 24. Public QR page in a private window: masked name, status, Mission only
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(verifyPath);
  await expect(anon.getByText('Valid Appointment Receipt')).toBeVisible();
  await expect(anon.getByText('Appointment booked', { exact: true })).toBeVisible();
  await expect(anon.getByText('Embassy of India, Washington')).toBeVisible();
  await expect(anon.getByText('K***a I**r')).toBeVisible();
  await expect(anon.getByText(app.email)).toHaveCount(0);
  expect(await axe(anon)).toEqual([]);

  // A logged-in officer of that application scanning the QR lands on the review page [BR-O4-07]
  await officer.goto(verifyPath);
  await expect(officer).toHaveURL(new RegExp(`/officer/applications/${app.id}`));

  // Officer: the appointment shows in the day view for that date
  const appt = (await (await page.request.get(`/api/v1/applications/${app.id}/appointment`)).json()) as { start: string };
  const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(appt.start));
  await officer.goto(`/officer/appointments?date=${localDay}`);
  await expect(officer.getByRole('link', { name: app.applicationNo })).toBeVisible();

  // Reschedule, then cancel
  await page.goto(`/applications/${app.id}/book`);
  await page.getByRole('button', { name: 'Reschedule' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reschedule appointment' })).toBeVisible();
  await page.getByRole('button', { name: /seats$/ }).nth(4).click();
  await page.getByRole('list', { name: /^Times on / }).getByRole('button', { disabled: false }).first().click();
  await expect(page.getByText('Replaces')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm new time' }).click();
  await expect(page.getByText('You can reschedule 1 more time or cancel up to 24 hours before the appointment.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel appointment' }).click();
  await page.getByRole('dialog', { name: 'Cancel this appointment?' }).getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Book appointment' })).toBeVisible();
  await page.goto('/receipts');
  await expect(page.getByText('Not valid – replaced by a newer receipt')).toBeVisible();
  await expect(page.getByText('Not valid – appointment cancelled')).toBeVisible();
  await anon.goto(verifyPath);
  await expect(anon.getByText('Not valid – this receipt was superseded')).toBeVisible();
  await anon.context().close();
  await officer.context().close();
});
