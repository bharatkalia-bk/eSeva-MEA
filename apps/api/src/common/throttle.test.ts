import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../prisma.service.js';
import { client, startApp } from '../test-utils.js';

let app: INestApplication;
let prisma: PrismaService;
const ROUTE = 'CaptchaController.audio:';
const audio = () => `/api/v1/auth/captcha/${randomUUID()}/audio`;

beforeAll(async () => {
  process.env.DISABLE_RATE_LIMIT = 'false'; // this file only (each test file has its own environment)
  ({ app, prisma } = await startApp());
});
beforeEach(async () => {
  await prisma.rateLimit.deleteMany({ where: { key: { startsWith: ROUTE } } });
});
afterAll(async () => {
  process.env.DISABLE_RATE_LIMIT = 'true';
  await app.close();
});

describe('rate limits held in the database (PRD §12)', () => {
  it('5 per minute per IP on captcha audio, then 429; the count is shared by every instance', async () => {
    const web = client(app);
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await web.post(audio())).status);
    expect(statuses).toEqual([400, 400, 400, 400, 400]); // unknown captcha, but each request is counted
    const sixth = await web.post(audio());
    expect(sixth.status).toBe(429);
    expect(sixth.body.message).toBe('Too many requests. Please wait a minute and try again.');
    expect((await prisma.rateLimit.findFirstOrThrow({ where: { key: { startsWith: ROUTE } } })).count).toBe(6);

    // A second app instance (another serverless function) sees the same counter
    const other = await startApp();
    expect((await client(other.app).post(audio())).status).toBe(429);
    await other.app.close();
  });

  it('a new window starts once the minute has passed', async () => {
    const web = client(app);
    for (let i = 0; i < 6; i++) await web.post(audio());
    expect((await web.post(audio())).status).toBe(429);
    await prisma.rateLimit.updateMany({ where: { key: { startsWith: ROUTE } }, data: { windowStart: new Date(Date.now() - 61_000) } });
    expect((await web.post(audio())).status).toBe(400);
  });

  it('a forged X-Forwarded-For header does not get around the limit (outside Vercel)', async () => {
    const web = client(app);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await web.postWith(audio(), {}, { 'X-Forwarded-For': `10.0.0.${i}` })).status);
    expect(statuses[5]).toBe(429);
  });
});
