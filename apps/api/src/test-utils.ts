import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from './create-app.js';
import { PrismaService } from './prisma.service.js';

export const CAPTCHA = { captchaId: '00000000-0000-4000-8000-000000000000', captchaAnswer: 'TESTPASS' };

export async function startApp() {
  const app = await createApp();
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** A cookie-keeping client that sends the CSRF header like the web app does. */
export function client(app: INestApplication) {
  const agent = request.agent(app.getHttpServer());
  let csrf = '';
  const ensure = async () => {
    if (csrf) return;
    const res = await agent.get('/api/v1/auth/csrf');
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('eseva_csrf='));
    csrf = cookie?.split(';')[0].split('=')[1] ?? '';
  };
  return {
    agent,
    get: (url: string) => agent.get(url),
    post: async (url: string, body?: object) => {
      await ensure();
      return agent.post(url).set('X-CSRF-Token', csrf).send(body ?? {});
    },
    put: async (url: string, body?: object) => {
      await ensure();
      return agent.put(url).set('X-CSRF-Token', csrf).send(body ?? {});
    },
  };
}

export const uniqueEmail = (tag: string) => `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
export const uniquePassport = () => `T${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

export function registration(email: string, passportNo = uniquePassport()) {
  return {
    firstName: 'Test',
    surname: 'Applicant',
    email,
    mobileCountry: 'US',
    mobile: '2025550143',
    dob: '12-04-1990',
    passportNo,
    nationality: 'INDIA',
    password: 'Applicant@123',
    confirmPassword: 'Applicant@123',
    acceptTerms: true,
    ...CAPTCHA,
  };
}

/** Reads the 6-digit code / link token from the latest email to this address. */
export async function latestMail(prisma: PrismaService, to: string, event: string) {
  const mail = await prisma.emailLog.findFirst({ where: { to, event }, orderBy: { createdAt: 'desc' } });
  return {
    mail,
    code: mail?.body?.match(/\b(\d{6})\b/)?.[1],
    token: mail?.body?.match(/token=([\w-]+)/)?.[1],
  };
}
