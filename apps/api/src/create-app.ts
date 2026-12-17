import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { csrf } from './common/csrf.js';
import { assertConfig } from './config.js';

/** Builds the Nest app with the settings shared by local dev, tests and the Vercel function. */
export async function createApp(): Promise<NestExpressApplication> {
  assertConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: process.env.NODE_ENV === 'test' ? ['error'] : ['error', 'warn', 'log'],
  });
  // Vercel sits in front of the function: trust its X-Forwarded-For for client IPs (rate limits, audit)
  app.set('trust proxy', 1);
  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());
  app.use(csrf);
  app.useBodyParser('json', { limit: '100kb' });
  const origin = process.env.WEB_ORIGIN?.split(',').map((o) => o.trim());
  app.enableCors({ origin: origin ?? false, credentials: true });
  // Protected responses must never be cached [BR-C2-04]
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  return app;
}
