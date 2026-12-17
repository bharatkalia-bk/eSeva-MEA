import { Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { config } from '../config.js';
import { randomToken, safeEqual, sha256 } from '../common/crypto.js';
import { unauthorized, type ClientInfo } from '../common/http.js';
import { PrismaService } from '../prisma.service.js';

export const ACCESS_COOKIE = 'eseva_at';
export const REFRESH_COOKIE = 'eseva_rt';
const REFRESH_PATH = '/api/v1/auth';

export type AuthUser = { userId: string; role: 'APPLICANT' | 'OFFICER'; sessionId: string; mustChangePassword?: boolean };

/**
 * JWT access token (15 min) in an httpOnly cookie + rotating refresh token tied to a Session row
 * (PRD §3). Sessions end after 15 idle minutes [BR-C2-01] and on logout/password change.
 */
@Injectable()
export class SessionService {
  private readonly key = new TextEncoder().encode(config.jwtAccessSecret);

  constructor(private readonly prisma: PrismaService) {}

  async start(res: Response, userId: string, role: AuthUser['role'], client: ClientInfo) {
    const secret = randomToken();
    const session = await this.prisma.session.create({
      data: { userId, refreshTokenHash: sha256(secret), ip: client.ip, userAgent: client.userAgent },
    });
    await this.setCookies(res, { userId, role, sessionId: session.id }, `${session.id}.${secret}`);
    return session;
  }

  /** Rotates the refresh token. Reuse of an old token revokes the session (token theft). */
  async refresh(res: Response, cookie: string | undefined) {
    const [sessionId, secret] = (cookie ?? '').split('.');
    if (!sessionId || !secret) throw unauthorized('Your session has ended. Please log in again.', { code: 'SESSION_EXPIRED' });
    const session = await this.prisma.session.findUnique({ where: { id: sessionId }, include: { user: true } }).catch(() => null);
    if (!session || session.revokedAt) throw unauthorized('Your session has ended. Please log in again.', { code: 'SESSION_EXPIRED' });
    if (!safeEqual(session.refreshTokenHash, sha256(secret))) {
      await this.revoke(session.id);
      throw unauthorized('Your session has ended. Please log in again.', { code: 'SESSION_EXPIRED' });
    }
    if (this.isIdle(session.lastSeenAt) || this.isTooOld(session.createdAt) || session.user.status !== 'ACTIVE') {
      await this.revoke(session.id);
      throw unauthorized('Your session ended because you were inactive. Please log in again.', { code: 'SESSION_EXPIRED' });
    }
    const next = randomToken();
    await this.prisma.session.update({ where: { id: session.id }, data: { refreshTokenHash: sha256(next), lastSeenAt: new Date() } });
    await this.setCookies(res, { userId: session.userId, role: session.user.role, sessionId: session.id }, `${session.id}.${next}`);
    return { userId: session.userId, role: session.user.role, sessionId: session.id } satisfies AuthUser;
  }

  /** Verifies the access cookie and that its session is still live and not idle. */
  async verify(token: string | undefined): Promise<AuthUser> {
    if (!token) throw unauthorized(undefined, { code: 'NO_SESSION' });
    let payload: { sub?: string; role?: string; sid?: string };
    try {
      ({ payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'], issuer: 'eseva' }));
    } catch {
      throw unauthorized('Your session needs to be refreshed.', { code: 'TOKEN_EXPIRED' });
    }
    const session = await this.prisma.session
      .findUnique({ where: { id: payload.sid ?? '' }, include: { user: { select: { status: true, mustChangePassword: true } } } })
      .catch(() => null);
    if (!session || session.revokedAt || session.userId !== payload.sub || session.user.status !== 'ACTIVE')
      throw unauthorized('Your session has ended. Please log in again.', { code: 'SESSION_EXPIRED' });
    if (this.isIdle(session.lastSeenAt)) {
      await this.revoke(session.id);
      throw unauthorized('Your session ended because you were inactive. Please log in again.', { code: 'SESSION_EXPIRED' });
    }
    // Activity keeps the session alive; write at most once a minute
    if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    }
    return { userId: session.userId, role: payload.role as AuthUser['role'], sessionId: session.id, mustChangePassword: session.user.mustChangePassword };
  }

  async revoke(sessionId: string) {
    await this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAll(userId: string, exceptSessionId?: string) {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });
  }

  clearCookies(res: Response) {
    const base = { httpOnly: true, secure: config.cookieSecure, sameSite: 'strict' as const };
    res.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
    res.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_PATH });
  }

  private async setCookies(res: Response, user: AuthUser, refresh: string) {
    const token = await new SignJWT({ role: user.role, sid: user.sessionId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.userId)
      .setIssuer('eseva')
      .setIssuedAt()
      .setExpirationTime(`${config.accessTokenMinutes}m`)
      .sign(this.key);
    const base = { httpOnly: true, secure: config.cookieSecure, sameSite: 'strict' as const };
    res.cookie(ACCESS_COOKIE, token, { ...base, path: '/', maxAge: config.accessTokenMinutes * 60_000 });
    res.cookie(REFRESH_COOKIE, refresh, { ...base, path: REFRESH_PATH, maxAge: config.refreshTokenDays * 86_400_000 });
  }

  private isIdle(lastSeen: Date) {
    return Date.now() - lastSeen.getTime() > config.sessionIdleMinutes * 60_000;
  }
  private isTooOld(created: Date) {
    return Date.now() - created.getTime() > config.refreshTokenDays * 86_400_000;
  }
}
