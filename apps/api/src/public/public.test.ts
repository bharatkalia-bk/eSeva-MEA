import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../prisma.service.js';
import { CAPTCHA, client, startApp } from '../test-utils.js';

let app: INestApplication;
let prisma: PrismaService;

beforeAll(async () => {
  ({ app, prisma } = await startApp());
});
afterAll(() => app.close());

describe('Find your Mission (demo step 1)', () => {
  it('USA → Washington shows the three seeded services', async () => {
    const web = client(app);
    const countries = (await web.get('/api/v1/countries')).body as { id: string; name: string }[];
    const usa = countries.find((c) => c.name === 'United States of America')!;
    expect(usa).toBeTruthy();
    const missions = (await web.get(`/api/v1/countries/${usa.id}/missions`)).body as { id: string; code: string }[];
    const was = missions.find((m) => m.code === 'WAS')!;
    const detail = (await web.get(`/api/v1/missions/${was.id}`)).body;
    expect(detail.name).toBe('Embassy of India, Washington');
    expect(detail.services.map((s: { code: string }) => s.code).sort()).toEqual(['CRB', 'CRD', 'DRB']);
  });

  it('service info panel lists the 11 CRB documents and the fee', async () => {
    const web = client(app);
    const ms = await prisma.missionService.findFirstOrThrow({ where: { mission: { code: 'WAS' }, service: { code: 'CRB' } } });
    const info = (await web.get(`/api/v1/mission-services/${ms.id}`)).body;
    expect(info.documents).toHaveLength(11);
    expect(info.documents.filter((d: { mandatory: boolean }) => d.mandatory)).toHaveLength(10);
    expect(info).toMatchObject({ feeAmount: 20, feeCurrency: 'USD', approvalLevels: 1 });
  });

  it('services list counts Missions', async () => {
    const services = (await client(app).get('/api/v1/services')).body as { code: string; missionCount: number }[];
    expect(services.find((s) => s.code === 'CRB')!.missionCount).toBeGreaterThan(10);
  });
});

describe('notices [F11]', () => {
  it('returns active portal-wide notices without a Mission', async () => {
    const rows = (await client(app).get('/api/v1/notices')).body as { title: string }[];
    expect(rows.map((r) => r.title)).toContain('New eSeva portal');
  });
});

describe('public tracker [F13]', () => {
  it('shows only status and Mission for a matching number + DOB', async () => {
    const app124 = await prisma.application.findFirst({ where: { applicationNo: 'WAS/CRB/2026/000124' } });
    if (!app124) return; // demo seed not loaded
    const web = client(app);
    const res = await web.post('/api/v1/public/track', { applicationNo: 'was/crb/2026/000124', dob: '12-04-1990', ...CAPTCHA });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ applicationNo: 'WAS/CRB/2026/000124', status: 'OBJECTION_RAISED', statusLabel: 'Objection raised', mission: 'Embassy of India, Washington' });
  });

  it('gives the same answer for a wrong DOB or number', async () => {
    const web = client(app);
    const res = await web.post('/api/v1/public/track', { applicationNo: 'WAS/CRB/2026/999999', dob: '01-01-1990', ...CAPTCHA });
    expect(res.status).toBe(404);
  });
});

describe('captcha', () => {
  it('issues an SVG and refuses a wrong answer once, single-use', async () => {
    const web = client(app);
    const cap = (await web.post('/api/v1/auth/captcha')).body;
    expect(cap.svg).toMatch(/^<svg/);
    expect(cap).not.toHaveProperty('audio');
    const res = await web.post('/api/v1/auth/login', { email: 'x@y.test', password: 'x', captchaId: cap.captchaId, captchaAnswer: 'WRONG' });
    expect(res.status).toBe(400);
    expect(res.body.fieldErrors.captchaAnswer).toBeTruthy();
    // Audio text is gone once the captcha is used
    expect((await web.post(`/api/v1/auth/captcha/${cap.captchaId}/audio`)).status).toBe(400);
  });

  it('accepts the right answer to the sum and reads it aloud in words', async () => {
    const { createHash } = await import('node:crypto');
    const web = client(app);
    const cap = (await web.post('/api/v1/auth/captcha')).body;
    const row = await prisma.captcha.findUniqueOrThrow({ where: { id: cap.captchaId } });
    const answer = Array.from({ length: 100 }, (_, n) => String(n)).find((n) => createHash('sha256').update(n).digest('hex') === row.answerHash);
    expect(answer).toBeDefined();
    const audio = (await web.post(`/api/v1/auth/captcha/${cap.captchaId}/audio`)).body;
    expect(audio.text).toMatch(/^What is \d+ (plus|minus|times|divided by) \d+\?$/);
    // Correct captcha → the request gets past the captcha to the (wrong) credentials check
    const res = await web.post('/api/v1/auth/login', { email: 'nobody@example.test', password: 'x', captchaId: cap.captchaId, captchaAnswer: ` 0${answer} ` });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('BAD_CREDENTIALS');
  });
});

describe('audit log is insert-only [BR-S4-01]', () => {
  it('refuses UPDATE and DELETE', async () => {
    const row = await prisma.auditLog.create({ data: { action: 'TEST', entity: 'Test' } });
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { action: 'X' } })).rejects.toThrow(/insert-only/);
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/insert-only/);
  });
});
