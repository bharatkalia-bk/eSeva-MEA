import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../prisma.service.js';
import { CAPTCHA, client, latestMail, registration, startApp, uniqueEmail } from '../test-utils.js';

let app: INestApplication;
let prisma: PrismaService;

beforeAll(async () => {
  ({ app, prisma } = await startApp());
});
afterAll(() => app.close());

describe('CSRF', () => {
  it('refuses a POST without the CSRF header', async () => {
    const c = client(app);
    await c.get('/api/v1/auth/csrf');
    const res = await c.agent.post('/api/v1/auth/login').send({ email: 'a@b.test', password: 'x', ...CAPTCHA });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CSRF');
  });
});

describe('register → activate → login → me → logout (demo steps 2–5)', () => {
  const email = uniqueEmail('flow');
  let web: ReturnType<typeof client>;
  beforeAll(() => {
    web = client(app);
  });

  it('registers an inactive account and emails a 6-digit code [BR-A1-04]', async () => {
    const res = await web.post('/api/v1/auth/register', registration(email));
    expect(res.status).toBe(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.status).toBe('INACTIVE');
    const { code, token } = await latestMail(prisma, email, 'ACTIVATION_CODE');
    expect(code).toMatch(/^\d{6}$/);
    expect(token).toBeTruthy();
  });

  it('rejects a duplicate email and a duplicate passport [BR-A1-01, BR-A1-02]', async () => {
    const dupEmail = await web.post('/api/v1/auth/register', registration(email));
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.fieldErrors.email).toMatch(/already registered/);
    const p = await prisma.applicantProfile.findFirstOrThrow({ where: { user: { email } } });
    const dupPassport = await web.post('/api/v1/auth/register', registration(uniqueEmail('dup'), p.passportNo));
    expect(dupPassport.status).toBe(409);
    expect(dupPassport.body.fieldErrors.passportNo).toMatch(/contact your Mission/);
  });

  it('validates the form on the server too', async () => {
    const res = await web.post('/api/v1/auth/register', { ...registration(uniqueEmail('bad')), password: 'weak', confirmPassword: 'other', dob: '31-02-1990' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fieldErrors)).toEqual(expect.arrayContaining(['password', 'confirmPassword', 'dob']));
  });

  it('blocks login until activated [BR-A1-05]', async () => {
    const res = await web.post('/api/v1/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_INACTIVE');
  });

  it('rejects a wrong code, then activates with the right one', async () => {
    const { code } = await latestMail(prisma, email, 'ACTIVATION_CODE');
    const wrong = await web.post('/api/v1/auth/activate', { email, code: code === '000000' ? '111111' : '000000' });
    expect(wrong.status).toBe(400);
    const ok = await web.post('/api/v1/auth/activate', { email, code });
    expect(ok.status).toBe(200);
    expect(ok.body.activated).toBe(true);
  });

  it('logs in, sends a new user to Complete profile, and /me works', async () => {
    const res = await web.post('/api/v1/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });
    expect(res.status).toBe(200);
    expect(res.body.next).toBe('/profile/complete');
    const cookies = ([] as string[]).concat(res.headers['set-cookie']);
    expect(cookies.find((c) => c.startsWith('eseva_at='))).toMatch(/HttpOnly/i);
    expect(cookies.find((c) => c.startsWith('eseva_at='))).toMatch(/SameSite=Strict/i);
    const me = await web.get('/api/v1/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email, role: 'APPLICANT', firstName: 'Test', profileComplete: false });
  });

  it('rotates the refresh token', async () => {
    const res = await web.post('/api/v1/auth/refresh');
    expect(res.status).toBe(200);
    expect((await web.get('/api/v1/me')).status).toBe(200);
  });

  it('logout revokes the session: protected pages stop working [BR-C2-04]', async () => {
    const out = await web.post('/api/v1/auth/logout');
    expect(out.status).toBe(200);
    expect((await web.get('/api/v1/me')).status).toBe(401);
    expect((await web.post('/api/v1/auth/refresh')).status).toBe(401);
  });
});

describe('lockout after 5 wrong passwords [BR-A1-06]', () => {
  it('shows remaining attempts after the 3rd failure, then locks and emails', async () => {
    const email = uniqueEmail('lock');
    const web = client(app);
    await web.post('/api/v1/auth/register', registration(email));
    const { code } = await latestMail(prisma, email, 'ACTIVATION_CODE');
    await web.post('/api/v1/auth/activate', { email, code });

    const attempt = () => web.post('/api/v1/auth/login', { email, password: 'Wrong@1234', ...CAPTCHA });
    expect((await attempt()).body.attemptsLeft).toBeUndefined();
    await attempt();
    expect((await attempt()).body.attemptsLeft).toBe(2);
    expect((await attempt()).body.attemptsLeft).toBe(1);
    const locked = await attempt();
    expect(locked.status).toBe(403);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
    // Even the right password is refused while locked
    const right = await web.post('/api/v1/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });
    expect(right.body.code).toBe('ACCOUNT_LOCKED');
    expect((await latestMail(prisma, email, 'ACCOUNT_LOCKED')).mail).toBeTruthy();
  });
});

describe('forgot / reset password [BR-A1-07]', () => {
  it('does not reveal whether an email exists', async () => {
    const web = client(app);
    const a = await web.post('/api/v1/auth/forgot-password', { email: uniqueEmail('nobody'), ...CAPTCHA });
    expect(a.status).toBe(200);
    expect(a.body.message).toMatch(/If this email is registered/);
  });

  it('resets once, refuses reuse and recent passwords, and ends all sessions', async () => {
    const email = uniqueEmail('reset');
    const web = client(app);
    await web.post('/api/v1/auth/register', registration(email));
    await web.post('/api/v1/auth/activate', { email, code: (await latestMail(prisma, email, 'ACTIVATION_CODE')).code });
    await web.post('/api/v1/auth/login', { email, password: 'Applicant@123', ...CAPTCHA });
    expect((await web.get('/api/v1/me')).status).toBe(200);

    await web.post('/api/v1/auth/forgot-password', { email, ...CAPTCHA });
    const { token } = await latestMail(prisma, email, 'PASSWORD_RESET');
    const same = await web.post('/api/v1/auth/reset-password', { token, password: 'Applicant@123', confirmPassword: 'Applicant@123' });
    expect(same.status).toBe(400);
    expect(same.body.fieldErrors.password).toMatch(/different/);

    const ok = await web.post('/api/v1/auth/reset-password', { token, password: 'NewPass@456', confirmPassword: 'NewPass@456' });
    expect(ok.status).toBe(200);
    expect((await web.get('/api/v1/me')).status).toBe(401);
    const reuse = await web.post('/api/v1/auth/reset-password', { token, password: 'Other@7890', confirmPassword: 'Other@7890' });
    expect(reuse.status).toBe(400);
    const login = await web.post('/api/v1/auth/login', { email, password: 'NewPass@456', ...CAPTCHA });
    expect(login.status).toBe(200);
    expect((await latestMail(prisma, email, 'PASSWORD_CHANGED')).mail).toBeTruthy();
  });
});

describe('seeded officer must change password on first login [BR-ST-06]', () => {
  it('routes to change password and blocks other endpoints until done', async () => {
    const email = uniqueEmail('officer');
    const officer = await prisma.officerProfile.findFirstOrThrow({ include: { user: true } });
    const bcrypt = (await import('bcryptjs')).default;
    const user = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash('Officer@123', 4), role: 'OFFICER', status: 'ACTIVE', mustChangePassword: true },
    });
    await prisma.officerProfile.create({ data: { userId: user.id, missionId: officer.missionId, fullName: 'Test Officer', designation: 'Consular Officer', active: false } });

    const web = client(app);
    const login = await web.post('/api/v1/auth/login', { email, password: 'Officer@123', ...CAPTCHA });
    expect(login.body.next).toBe('/change-password');
    expect((await web.get('/api/v1/me/login-history')).body.code).toBe('MUST_CHANGE_PASSWORD');
    const changed = await web.post('/api/v1/auth/change-password', { currentPassword: 'Officer@123', password: 'Officer@456', confirmPassword: 'Officer@456' });
    expect(changed.status).toBe(200);
    expect(changed.body.next).toBe('/officer/dashboard');
    expect((await web.get('/api/v1/me/login-history')).status).toBe(200);
  });
});
