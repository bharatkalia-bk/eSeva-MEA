import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { approvedApplication, call, CAPTCHA, officerFor, submittedApplication } from './helpers';

/**
 * Phase 7 sweep (PRD §12 accessibility, DBIM/GIGW checklists): every route, in normal, high-contrast and 200% text,
 * on desktop, tablet and mobile. Per page: 0 serious/critical axe issues, exactly one H1, skip link first in tab
 * order, no sideways scrolling, Hindi text marked lang="hi", footer identity present.
 */
type Mode = 'normal' | 'high-contrast' | 'text-200';
type State = BrowserContextOptions['storageState'];

async function audit(page: Page, label: string, mode: Mode) {
  const problems: string[] = [];
  await expect(page.getByRole('heading', { level: 1 }).first(), `${label}: H1 visible`).toBeVisible();
  if (mode === 'text-200') await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical'))
    problems.push(`axe ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
  const facts = await page.evaluate(() => {
    const focusable = [...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
      (el) => !el.closest('[aria-hidden="true"]') && el.tabIndex >= 0,
    );
    const devanagari: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (/[ऀ-ॿ]/.test(n.textContent ?? '') && !n.parentElement?.closest('[lang="hi"]')) devanagari.push((n.textContent ?? '').trim().slice(0, 20));
    }
    const footer = document.querySelector('footer')?.textContent ?? '';
    return {
      h1: document.querySelectorAll('h1').length,
      first: focusable[0] ? `${focusable[0].tagName} ${focusable[0].getAttribute('href') ?? ''} ${focusable[0].textContent?.trim()}` : 'none',
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      devanagari,
      positiveTabindex: document.querySelectorAll('[tabindex]:not([tabindex="0"]):not([tabindex="-1"])').length,
      footer: /Last updated/.test(footer) && /National Portal of India/.test(footer),
      lang: document.documentElement.lang,
    };
  });
  if (facts.h1 !== 1) problems.push(`${facts.h1} H1 elements`);
  if (!/^A #main Skip to main content/.test(facts.first)) problems.push(`first focusable is "${facts.first}"`);
  if (facts.overflow > 1) problems.push(`scrolls sideways by ${facts.overflow}px`);
  if (facts.devanagari.length) problems.push(`Hindi text without lang="hi": ${facts.devanagari.join(' | ')}`);
  if (facts.positiveTabindex) problems.push(`${facts.positiveTabindex} elements with positive tabindex`);
  if (!facts.footer) problems.push('footer lacks "Last updated" or National Portal link');
  if (facts.lang !== 'en') problems.push(`html lang="${facts.lang}"`);
  return problems.map((p) => `${label} [${mode}]: ${p}`);
}

/** Shared state for all modes: an approved + booked applicant, one with an objection, an officer, a draft, a new account. */
async function makeWorld(browser: Browser) {
  const booked = await (await browser.newContext()).newPage();
  const { app, officer } = await approvedApplication(booked, browser);
  const detail = (await (await booked.request.get(`/api/v1/applications/${app.id}`)).json()) as { mission: { id: string }; missionServiceId: string };
  const avail = (await (await booked.request.get(`/api/v1/missions/${detail.mission.id}/availability`)).json()) as { days: { slots: { start: string; seatsLeft: number }[] }[] };
  const slot = avail.days.flatMap((d) => d.slots).find((s) => s.seatsLeft > 0)!;
  expect((await call(booked, 'post', `/applications/${app.id}/appointment`, { slotStart: slot.start })).status()).toBe(201);
  const draft = (await (await call(booked, 'post', '/applications', { missionServiceId: detail.missionServiceId, formData: { childFirstName: 'Asha' } })).json()) as { id: string };

  const objected = await (await browser.newContext()).newPage();
  const b = await submittedApplication(objected);
  const officerB = await officerFor(browser, b.applicationNo);
  await officerB.request.get(`/api/v1/officer/applications/${b.id}`);
  expect((await call(officerB, 'post', `/officer/applications/${b.id}/objection`, { remarks: 'Passport copy not clear', flaggedDocuments: ['MOTHER_PASSPORT'] })).status()).toBe(200);
  await officerB.context().close();

  // A new account that has not completed its profile
  const fresh = await (await browser.newContext()).newPage();
  const email = `e2e.sweep.${Date.now()}@example.test`;
  await call(fresh, 'post', '/auth/register', {
    firstName: 'Ravi',
    surname: 'Menon',
    email,
    mobileCountry: 'IN',
    mobile: '9876543210',
    dob: '02-02-1990',
    passportNo: `R${String(Date.now()).slice(-8)}`,
    nationality: 'INDIA',
    password: 'Applicant@123',
    confirmPassword: 'Applicant@123',
    acceptTerms: true,
    ...CAPTCHA,
  });
  const mails = (await (await fresh.request.get(`/api/v1/dev/outbox?to=${encodeURIComponent(email)}`)).json()) as { body: string }[];
  await call(fresh, 'post', '/auth/activate', { email, code: mails[0].body.match(/\b(\d{6})\b/)![1] });
  await call(fresh, 'post', '/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });

  const world = {
    bookedState: await booked.context().storageState(),
    objectedState: await objected.context().storageState(),
    officerState: await officer.context().storageState(),
    freshState: await fresh.context().storageState(),
    appId: app.id,
    draftId: draft.id,
    objectedId: b.id,
  };
  for (const p of [booked, objected, officer, fresh]) await p.context().close();
  return world;
}

const PUBLIC = [
  '/',
  '/login',
  '/register',
  '/activate',
  '/forgot-password',
  '/reset-password?token=x',
  '/styleguide',
  '/verify/unknown-receipt-code-000',
  '/no-such-page',
  ...['website-policies', 'terms-of-use', 'privacy-policy', 'copyright-policy', 'hyperlinking-policy', 'accessibility-statement', 'help', 'sitemap', 'feedback', 'contact-us', 'screen-reader-access'].map(
    (s) => `/${s}`,
  ),
];

/** Which modes run on which screen size (keeps the run time sensible). */
const MODES: Record<string, Mode[]> = { desktop: ['normal', 'high-contrast', 'text-200'], mobile: ['normal', 'high-contrast'], tablet: ['normal'] };

let world: Awaited<ReturnType<typeof makeWorld>> | null = null;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  world = await makeWorld(browser);
});

for (const mode of ['normal', 'high-contrast', 'text-200'] as Mode[]) {
  test(`every route passes the checklist – ${mode}`, async ({ browser }, info) => {
    test.skip(!MODES[info.project.name]?.includes(mode), `${mode} is checked on another screen size`);
    test.setTimeout(600_000);
    const w = world!;
    const problems: string[] = [];
    const visit = async (state: State, routes: string[]) => {
      const ctx = await browser.newContext({ ...info.project.use, storageState: state });
      const page = await ctx.newPage();
      if (mode === 'high-contrast') await page.addInitScript(() => localStorage.setItem('eseva.highContrast', 'true'));
      for (const route of routes) {
        await page.goto(route);
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
        problems.push(...(await audit(page, route, mode)));
      }
      await ctx.close();
    };
    await visit(undefined, PUBLIC);
    await visit(w.bookedState, [
      '/dashboard',
      '/profile',
      '/login-history',
      '/notices',
      '/help-faqs',
      '/change-password',
      '/apply',
      `/apply/${w.draftId}?step=2`,
      `/apply/${w.draftId}?step=3`,
      '/applications',
      `/applications/${w.appId}`,
      `/applications/${w.appId}/book`,
      '/appointments',
      '/receipts',
    ]);
    await visit(w.objectedState, [
      '/dashboard',
      `/applications/${w.objectedId}`,
      `/applications/${w.objectedId}/respond`,
      `/applications/${w.objectedId}/respond?step=3`,
      `/applications/${w.objectedId}/respond?step=4`,
    ]);
    await visit(w.freshState, ['/profile/complete']);
    await visit(w.officerState, ['/officer/dashboard', '/officer/applications', '/officer/applications?tab=all', `/officer/applications/${w.appId}`, '/officer/appointments', '/officer/help']);
    expect(problems, problems.join('\n')).toEqual([]);
  });
}
