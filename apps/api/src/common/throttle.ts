import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { clientInfo, tooMany } from './http.js';

/**
 * Per-IP rate limiting (PRD §12: auth 10/min/IP, tracker 5/min/IP).
 * Replaces @nestjs/throttler, which is CommonJS and cannot load ESM-only NestJS 12 on Vercel.
 * Counters are in memory per function instance (DECISIONS.md D19).
 */
type Limit = { limit: number; ttl: number };
const KEY = 'rateLimit';
const DEFAULT: Limit = { limit: 120, ttl: 60_000 };

/** Same call shape as @nestjs/throttler: @Throttle({ default: { limit, ttl } }). */
export const Throttle = (opts: { default: Limit }) => SetMetadata(KEY, opts.default);

const hits = new Map<string, { count: number; resetAt: number }>();

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext) {
    if (process.env.NODE_ENV !== 'production' && process.env.DISABLE_RATE_LIMIT === 'true') return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const rule = this.reflector.getAllAndOverride<Limit | undefined>(KEY, [ctx.getHandler(), ctx.getClass()]) ?? DEFAULT;
    const key = `${ctx.getClass().name}.${ctx.getHandler().name}:${clientInfo(req).ip}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + rule.ttl });
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      return true;
    }
    entry.count++;
    if (entry.count > rule.limit) throw tooMany('Too many requests. Please wait a minute and try again.');
    return true;
  }
}
