import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module.js';

/** Builds the Nest app with the settings shared by local dev and the Vercel function. */
export async function createApp(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());
  const origin = process.env.WEB_ORIGIN?.split(',').map((o) => o.trim());
  app.enableCors({ origin: origin ?? false, credentials: true });
  // Protected responses must never be cached [BR-C2-04]
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  return app;
}
