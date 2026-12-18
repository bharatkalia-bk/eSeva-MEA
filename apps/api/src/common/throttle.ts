import { Injectable, Logger, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PrismaService } from '../prisma.service.js';
import { clientInfo, tooMany } from './http.js';

/**
 * Per-IP rate limiting (PRD §12: auth 10/min/IP, tracker 5/min/IP).
 * Routes marked @Throttle (login, registration, captcha, tracker, booking…) count in Postgres, so the limit holds
 * across every serverless instance (DECISIONS.md D48). Everything else has a loose 120/min in-memory limit.
 * Replaces @nestjs/throttler, which is CommonJS and cannot load ESM-only NestJS 12 on Vercel.
 */
type Limit = { limit: number; ttl: number };
const KEY = 'rateLimit';
const DEFAULT: Limit = { limit: 120, ttl: 60_000 };
const SCHEMA = (process.env.DB_SCHEMA || 'eseva').replace(/[^a-zA-Z0-9_]/g, '');

/** Same call shape as @nestjs/throttler: @Throttle({ default: { limit, ttl } }). */
export const Throttle = (opts: { default: Limit }) => SetMetadata(KEY, opts.default);

const hits = new Map<string, { count: number; resetAt: number }>();

function memoryHit(key: string, rule: Limit) {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + rule.ttl });
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    return 1;
  }
  return ++entry.count;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly log = new Logger('RateLimit');
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  /** One atomic statement: start a new window or add one to the current window, and return the count. */
  private async dbHit(key: string, rule: Limit) {
    const rows = await this.prisma.$queryRawUnsafe<{ count: number }[]>(
      `INSERT INTO "${SCHEMA}"."RateLimit" ("key", "windowStart", "count") VALUES ($1, now() AT TIME ZONE 'UTC', 1)
       ON CONFLICT ("key") DO UPDATE SET
         "count" = CASE WHEN "RateLimit"."windowStart" <= (now() AT TIME ZONE 'UTC') - make_interval(secs => $2) THEN 1 ELSE "RateLimit"."count" + 1 END,
         "windowStart" = CASE WHEN "RateLimit"."windowStart" <= (now() AT TIME ZONE 'UTC') - make_interval(secs => $2) THEN now() AT TIME ZONE 'UTC' ELSE "RateLimit"."windowStart" END
       RETURNING "count"`,
      key,
      rule.ttl / 1000,
    );
    return Number(rows[0]?.count ?? 1);
  }

  async canActivate(ctx: ExecutionContext) {
    if (process.env.NODE_ENV !== 'production' && process.env.DISABLE_RATE_LIMIT === 'true') return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const marked = this.reflector.getAllAndOverride<Limit | undefined>(KEY, [ctx.getHandler(), ctx.getClass()]);
    const rule = marked ?? DEFAULT;
    const key = `${ctx.getClass().name}.${ctx.getHandler().name}:${clientInfo(req).ip}`;
    let count: number;
    if (marked) {
      try {
        count = await this.dbHit(key, rule);
      } catch (e) {
        // Never lock everyone out because the counter table is unavailable; fall back to this instance's memory
        this.log.warn(`Rate-limit store unavailable, using memory: ${(e as Error).message}`);
        count = memoryHit(key, rule);
      }
    } else count = memoryHit(key, rule);
    if (count > rule.limit) throw tooMany('Too many requests. Please wait a minute and try again.');
    return true;
  }
}

/** Removes counters older than a day (called by the daily cron). */
export async function purgeRateLimits(prisma: PrismaService) {
  return prisma.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(Date.now() - 86_400_000) } } });
}
