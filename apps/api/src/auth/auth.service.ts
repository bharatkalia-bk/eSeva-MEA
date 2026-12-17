import { HttpStatus, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { Response } from 'express';
import { parseDate, type Me } from '@eseva/shared';
import { config } from '../config.js';
import { AuditService } from '../common/audit.service.js';
import { randomToken, sha256, sixDigitCode } from '../common/crypto.js';
import { AppError, badRequest, conflict, forbidden, tooMany, unauthorized, type ClientInfo } from '../common/http.js';
import { CaptchaService } from '../captcha/captcha.service.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma.service.js';
import { SessionService, type AuthUser } from './session.service.js';

type RegisterData = {
  firstName: string;
  surname?: string;
  email: string;
  mobileCountry: string;
  mobile: string;
  dob: string;
  passportNo: string;
  nationality: string;
  password: string;
  captchaId: string;
  captchaAnswer: string;
};

const GENERIC_LOGIN_ERROR = 'The email or password is not correct.';
const fmtTime = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';

/** Account flows of PRD §7.2–7.5 and §8.1 (BR-A1-*, BR-C2-*). */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly captcha: CaptchaService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  // ───────────────────────── Register & activate ─────────────────────────

  async register(d: RegisterData, client: ClientInfo) {
    await this.captcha.verify(d.captchaId, d.captchaAnswer);
    if (await this.prisma.user.findUnique({ where: { email: d.email } })) {
      throw conflict('This email is already registered.', {
        code: 'EMAIL_EXISTS',
        fieldErrors: { email: 'This email is already registered. Log in, or use “Forgot password?” if you cannot.' },
      });
    }
    if (await this.prisma.applicantProfile.findUnique({ where: { passportNo: d.passportNo } })) {
      throw conflict('This passport is already registered.', {
        code: 'PASSPORT_EXISTS',
        fieldErrors: { passportNo: 'This passport is already registered. Please contact your Mission.' },
      });
    }
    const passwordHash = await bcrypt.hash(d.password, config.bcryptCost);
    const user = await this.prisma.user.create({
      data: {
        email: d.email,
        passwordHash,
        role: 'APPLICANT',
        status: 'INACTIVE',
        applicantProfile: {
          create: {
            firstName: d.firstName.trim(),
            surname: d.surname?.trim() || null,
            dob: new Date(`${parseDate(d.dob)}T00:00:00Z`),
            passportNo: d.passportNo,
            nationality: d.nationality,
            mobileCountryCode: d.mobileCountry,
            mobile: d.mobile.replace(/[^\d+]/g, ''),
          },
        },
      },
    });
    await this.sendActivation(user.id, user.email, d.firstName);
    await this.audit.record({ action: 'REGISTER', entity: 'User', entityId: user.id, userId: user.id, role: 'APPLICANT', client });
    return { email: user.email };
  }

  private async sendActivation(userId: string, email: string, name: string) {
    await this.prisma.otpToken.updateMany({ where: { userId, purpose: 'ACTIVATE', usedAt: null }, data: { usedAt: new Date() } });
    const code = sixDigitCode();
    const token = randomToken();
    await this.prisma.otpToken.create({
      data: {
        userId,
        purpose: 'ACTIVATE',
        codeHash: sha256(`${userId}:${code}`),
        linkTokenHash: sha256(token),
        expiresAt: new Date(Date.now() + config.activationCodeHours * 3_600_000),
      },
    });
    await this.mail.send('ACTIVATION_CODE', email, { name, code, link: `${config.appBaseUrl}/activate?token=${token}` });
  }

  async activate(input: { email: string; code: string } | { token: string }, client: ClientInfo) {
    const expired = () => badRequest('This code has expired. Request a new one.', { code: 'This code has expired. Request a new one.' });
    let otp;
    if ('token' in input) {
      otp = await this.prisma.otpToken.findUnique({ where: { linkTokenHash: sha256(input.token) }, include: { user: true } });
      if (!otp) throw badRequest('This activation link is not valid. Request a new code.');
      if (otp.user.status === 'ACTIVE') return { alreadyActive: true };
      if (otp.usedAt || otp.expiresAt < new Date()) throw expired();
    } else {
      const user = await this.prisma.user.findUnique({ where: { email: input.email } });
      if (!user) throw badRequest('The code is not correct.', { code: 'The code is not correct. Check the email and try again.' });
      if (user.status === 'ACTIVE') return { alreadyActive: true };
      otp = await this.prisma.otpToken.findFirst({
        where: { userId: user.id, purpose: 'ACTIVATE', usedAt: null },
        orderBy: { createdAt: 'desc' },
        include: { user: true },
      });
      if (!otp || otp.expiresAt < new Date()) throw expired();
      if (otp.codeHash !== sha256(`${user.id}:${input.code}`)) {
        const attempts = otp.attempts + 1;
        await this.prisma.otpToken.update({
          where: { id: otp.id },
          data: { attempts, usedAt: attempts >= config.activationMaxAttempts ? new Date() : null },
        });
        if (attempts >= config.activationMaxAttempts) throw badRequest('Too many wrong codes. Request a new one.', { code: 'Too many wrong codes. Request a new one.' });
        throw badRequest('The code is not correct.', { code: 'The code is not correct. Check the email and try again.' });
      }
    }
    await this.prisma.$transaction([
      this.prisma.otpToken.update({ where: { id: otp.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: otp.userId }, data: { status: 'ACTIVE' } }),
    ]);
    await this.audit.record({ action: 'ACTIVATE', entity: 'User', entityId: otp.userId, userId: otp.userId, role: 'APPLICANT', client });
    return { activated: true };
  }

  /** Same answer whether or not the email exists (no account enumeration). */
  async resendActivation(d: { email: string; captchaId: string; captchaAnswer: string }) {
    await this.captcha.verify(d.captchaId, d.captchaAnswer);
    const user = await this.prisma.user.findUnique({ where: { email: d.email }, include: { applicantProfile: true } });
    if (user && user.status === 'INACTIVE') {
      const recent = await this.prisma.otpToken.findMany({
        where: { userId: user.id, purpose: 'ACTIVATE', createdAt: { gt: new Date(Date.now() - 3_600_000) } },
        orderBy: { createdAt: 'desc' },
      });
      if (recent[0] && Date.now() - recent[0].createdAt.getTime() < config.resendCooldownSeconds * 1000) {
        throw tooMany('Please wait a minute before asking for a new code.');
      }
      if (recent.length >= config.resendMaxPerHour) throw tooMany('You have asked for too many codes. Please try again in an hour.');
      await this.sendActivation(user.id, user.email, user.applicantProfile?.firstName ?? 'Applicant');
    }
    return { message: 'If this email has an account that is not yet activated, we have sent a new code.' };
  }

  // ───────────────────────── Login & sessions ─────────────────────────

  async login(res: Response, d: { email: string; password: string; captchaId: string; captchaAnswer: string }, client: ClientInfo) {
    await this.captcha.verify(d.captchaId, d.captchaAnswer);
    const user = await this.prisma.user.findUnique({ where: { email: d.email }, include: { applicantProfile: true, officerProfile: true } });
    if (!user) throw unauthorized(GENERIC_LOGIN_ERROR, { code: 'BAD_CREDENTIALS' });

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.recordLogin(user.id, false, client, 'LOGIN_BLOCKED_LOCKED');
      throw new AppError(HttpStatus.FORBIDDEN, `Your account is locked until ${fmtTime(user.lockedUntil)} after too many wrong passwords. You can reset your password to unlock it now.`, {
        code: 'ACCOUNT_LOCKED',
      });
    }

    if (!(await bcrypt.compare(d.password, user.passwordHash))) {
      const failed = user.failedLogins + 1;
      await this.recordLogin(user.id, false, client, 'LOGIN_FAILED');
      if (failed >= config.loginMaxAttempts) {
        const until = new Date(Date.now() + config.loginLockMinutes * 60_000);
        await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: until } });
        await this.audit.record({ action: 'ACCOUNT_LOCKED', entity: 'User', entityId: user.id, userId: user.id, role: user.role, client });
        await this.mail.send('ACCOUNT_LOCKED', user.email, { name: this.displayName(user).first, link: `${config.appBaseUrl}/forgot-password` });
        throw new AppError(HttpStatus.FORBIDDEN, `Too many wrong passwords. Your account is locked for ${config.loginLockMinutes} minutes. You can reset your password to unlock it now.`, {
          code: 'ACCOUNT_LOCKED',
        });
      }
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: failed } });
      const left = config.loginMaxAttempts - failed;
      // Show remaining attempts after the 3rd failure [BR-A1-06]
      throw unauthorized(failed >= 3 ? `${GENERIC_LOGIN_ERROR} ${left} attempt${left === 1 ? '' : 's'} left before your account is locked.` : GENERIC_LOGIN_ERROR, {
        code: 'BAD_CREDENTIALS',
        attemptsLeft: failed >= 3 ? left : undefined,
      });
    }

    if (user.status === 'INACTIVE') {
      throw forbidden('Your account is not activated.', { code: 'ACCOUNT_INACTIVE' });
    }
    if (user.status !== 'ACTIVE') throw forbidden('Your account is not active. Please contact support.', { code: 'ACCOUNT_DISABLED' });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date(), lastLoginIp: client.ip },
    });
    await this.recordLogin(user.id, true, client, 'LOGIN');
    await this.sessions.start(res, user.id, user.role, client);

    const next = user.mustChangePassword
      ? '/change-password'
      : user.role === 'OFFICER'
        ? '/officer/dashboard'
        : user.applicantProfile?.completedAt
          ? '/dashboard'
          : '/profile/complete';
    return { next };
  }

  private async recordLogin(userId: string, success: boolean, client: ClientInfo, action: string) {
    await this.prisma.loginEvent.create({ data: { userId, success, ip: client.ip, userAgent: client.userAgent } });
    await this.audit.record({ action, entity: 'User', entityId: userId, userId, client });
  }

  async logout(res: Response, user: AuthUser | undefined, client: ClientInfo) {
    if (user) {
      await this.sessions.revoke(user.sessionId);
      await this.audit.record({ action: 'LOGOUT', entity: 'User', entityId: user.userId, userId: user.userId, role: user.role, client });
    }
    this.sessions.clearCookies(res);
    return { ok: true };
  }

  // ───────────────────────── Passwords ─────────────────────────

  /** Always the same answer (no account enumeration) [BR-A1-07]. */
  async forgotPassword(d: { email: string; captchaId: string; captchaAnswer: string }, client: ClientInfo) {
    await this.captcha.verify(d.captchaId, d.captchaAnswer);
    const user = await this.prisma.user.findUnique({ where: { email: d.email }, include: { applicantProfile: true, officerProfile: true } });
    if (user && user.status !== 'DEACTIVATED') {
      await this.prisma.otpToken.updateMany({ where: { userId: user.id, purpose: 'RESET', usedAt: null }, data: { usedAt: new Date() } });
      const token = randomToken();
      await this.prisma.otpToken.create({
        data: { userId: user.id, purpose: 'RESET', codeHash: sha256(token), expiresAt: new Date(Date.now() + config.resetLinkMinutes * 60_000) },
      });
      await this.mail.send('PASSWORD_RESET', user.email, { name: this.displayName(user).first, link: `${config.appBaseUrl}/reset-password?token=${token}` });
      await this.audit.record({ action: 'PASSWORD_RESET_REQUESTED', entity: 'User', entityId: user.id, userId: user.id, client });
    }
    return { message: 'If this email is registered, we have sent a reset link. It is valid for 30 minutes.' };
  }

  async resetPassword(d: { token: string; password: string }, client: ClientInfo) {
    const otp = await this.prisma.otpToken.findFirst({ where: { purpose: 'RESET', codeHash: sha256(d.token) }, include: { user: true } });
    if (!otp || otp.usedAt || otp.expiresAt < new Date()) {
      throw badRequest('This reset link has expired or has already been used. Request a new one.', { code: 'RESET_LINK_INVALID' });
    }
    await this.setPassword(otp.userId, otp.user.passwordHash, otp.user.passwordHistory, d.password);
    await this.prisma.$transaction([
      this.prisma.otpToken.update({ where: { id: otp.id }, data: { usedAt: new Date() } }),
      // A reset also unlocks the account; an inactive account stays inactive
      this.prisma.user.update({ where: { id: otp.userId }, data: { failedLogins: 0, lockedUntil: null } }),
    ]);
    await this.sessions.revokeAll(otp.userId);
    await this.afterPasswordChange(otp.userId, 'PASSWORD_RESET', client);
    return { message: 'Your password has been changed. Please log in with your new password.' };
  }

  async changePassword(res: Response, user: AuthUser, d: { currentPassword: string; password: string }, client: ClientInfo) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    if (!(await bcrypt.compare(d.currentPassword, u.passwordHash))) {
      throw badRequest('Your current password is not correct.', { currentPassword: 'Your current password is not correct.' });
    }
    await this.setPassword(u.id, u.passwordHash, u.passwordHistory, d.password);
    await this.prisma.user.update({ where: { id: u.id }, data: { mustChangePassword: false } });
    // End every other session; keep this one but issue fresh tokens
    await this.sessions.revokeAll(u.id, user.sessionId);
    await this.afterPasswordChange(u.id, 'PASSWORD_CHANGED', client);
    const next = u.role === 'OFFICER' ? '/officer/dashboard' : '/dashboard';
    return { message: 'Your password has been changed.', next };
  }

  /** New password must differ from the current one and the last 3 [BR-A1-07]. */
  private async setPassword(userId: string, currentHash: string, history: unknown, password: string) {
    const previous = [currentHash, ...((Array.isArray(history) ? history : []) as string[])].slice(0, config.passwordHistory + 1);
    for (const h of previous) {
      if (await bcrypt.compare(password, h)) {
        throw badRequest('Choose a password you have not used recently.', { password: 'Choose a password that is different from your last 3 passwords.' });
      }
    }
    const hash = await bcrypt.hash(password, config.bcryptCost);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: hash, passwordHistory: previous.slice(0, config.passwordHistory) } });
  }

  private async afterPasswordChange(userId: string, action: string, client: ClientInfo) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { applicantProfile: true, officerProfile: true } });
    await this.mail.send('PASSWORD_CHANGED', u.email, { name: this.displayName(u).first });
    await this.audit.record({ action, entity: 'User', entityId: userId, userId, role: u.role, client });
  }

  // ───────────────────────── Me ─────────────────────────

  async me(user: AuthUser): Promise<Me> {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.userId },
      include: { applicantProfile: true, officerProfile: { include: { mission: true } } },
    });
    // "Last login" means the login before this session
    const session = await this.prisma.session.findUnique({ where: { id: user.sessionId } });
    const previous = await this.prisma.loginEvent.findFirst({
      where: { userId: u.id, success: true, at: { lt: new Date((session?.createdAt ?? new Date()).getTime() - 2000) } },
      orderBy: { at: 'desc' },
    });
    const name = this.displayName(u);
    return {
      id: u.id,
      email: u.email,
      role: u.role,
      firstName: name.first,
      fullName: name.full,
      lastLoginAt: previous?.at.toISOString() ?? null,
      lastLoginIp: previous?.ip ?? null,
      mustChangePassword: u.mustChangePassword,
      profileComplete: u.role === 'OFFICER' || !!u.applicantProfile?.completedAt,
      mission: u.officerProfile ? { id: u.officerProfile.mission.id, name: u.officerProfile.mission.name, city: u.officerProfile.mission.city, timezone: u.officerProfile.mission.timezone } : null,
      designation: u.officerProfile?.designation ?? null,
    };
  }

  async loginHistory(user: AuthUser) {
    const rows = await this.prisma.loginEvent.findMany({ where: { userId: user.userId }, orderBy: { at: 'desc' }, take: 10 });
    return rows.map((r) => ({ at: r.at.toISOString(), success: r.success, ip: r.ip, userAgent: r.userAgent }));
  }

  private displayName(u: { applicantProfile?: { firstName: string; surname: string | null } | null; officerProfile?: { fullName: string } | null }) {
    if (u.officerProfile) return { first: u.officerProfile.fullName.split(' ')[0], full: u.officerProfile.fullName };
    const first = u.applicantProfile?.firstName ?? 'Applicant';
    return { first, full: [first, u.applicantProfile?.surname].filter(Boolean).join(' ') };
  }
}
