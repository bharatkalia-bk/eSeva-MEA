import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '../common/throttle.js';
import { parseDate, STATUS_LABEL, trackSchema } from '@eseva/shared';
import { config } from '../config.js';
import { CaptchaService } from '../captcha/captcha.service.js';
import { Client, notFound, tooMany, ZodPipe, type ClientInfo } from '../common/http.js';
import { PrismaService } from '../prisma.service.js';

/** Public master data (PRD §9.4 "Masters") and the application tracker [F13]. */
@Controller()
export class PublicController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly captcha: CaptchaService,
  ) {}

  @Get('countries')
  async countries() {
    const rows = await this.prisma.country.findMany({
      where: { active: true, missions: { some: { active: true } } },
      orderBy: { name: 'asc' },
      include: { _count: { select: { missions: { where: { active: true } } } } },
    });
    return rows.map((c) => ({ id: c.id, name: c.name, iso2: c.iso2, missionCount: c._count.missions }));
  }

  @Get('countries/:id/missions')
  async missions(@Param('id', new ParseUUIDPipe()) id: string) {
    const rows = await this.prisma.mission.findMany({ where: { countryId: id, active: true }, orderBy: [{ type: 'asc' }, { city: 'asc' }] });
    return rows.map((m) => ({ id: m.id, code: m.code, name: m.name, type: m.type, city: m.city }));
  }

  @Get('missions/:id')
  async mission(@Param('id', new ParseUUIDPipe()) id: string) {
    const m = await this.prisma.mission.findFirst({
      where: { id, active: true },
      include: {
        country: true,
        services: { where: { active: true, service: { active: true } }, include: { service: true }, orderBy: { service: { name: 'asc' } } },
      },
    });
    if (!m) throw notFound('Mission not found.');
    return {
      id: m.id,
      code: m.code,
      name: m.name,
      type: m.type,
      city: m.city,
      country: m.country.name,
      address: m.address,
      timezone: m.timezone,
      workingDays: m.workingDays,
      workingHours: m.workingHours,
      phone: m.phone,
      email: m.email,
      services: m.services.map((ms) => ({
        missionServiceId: ms.id,
        serviceId: ms.serviceId,
        code: ms.service.code,
        name: ms.service.name,
        description: ms.service.description,
        feeAmount: Number(ms.feeAmount),
        feeCurrency: ms.feeCurrency,
      })),
    };
  }

  @Get('missions/:id/services')
  async missionServices(@Param('id', new ParseUUIDPipe()) id: string) {
    return (await this.mission(id)).services;
  }

  @Get('services')
  async services() {
    const rows = await this.prisma.service.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
      include: { _count: { select: { missionServices: { where: { active: true, mission: { active: true } } } } } },
    });
    return rows.map((s) => ({ id: s.id, code: s.code, name: s.name, description: s.description, missionCount: s._count.missionServices }));
  }

  /** Service information panel: description, eligibility, documents, fee, approval, Mission details. */
  @Get('mission-services/:id')
  async missionService(@Param('id', new ParseUUIDPipe()) id: string) {
    const ms = await this.prisma.missionService.findFirst({
      where: { id, active: true },
      include: { service: true, mission: true, formSchema: true, documentRequirements: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!ms) throw notFound('This service is not available at this Mission.');
    return {
      id: ms.id,
      service: { id: ms.service.id, code: ms.service.code, name: ms.service.name, description: ms.service.description, eligibility: ms.service.eligibility },
      mission: { id: ms.mission.id, countryId: ms.mission.countryId, code: ms.mission.code, name: ms.mission.name, city: ms.mission.city, address: ms.mission.address, workingHours: ms.mission.workingHours, timezone: ms.mission.timezone },
      feeAmount: Number(ms.feeAmount),
      feeCurrency: ms.feeCurrency,
      approvalLevels: ms.approvalLevels,
      instructions: ms.instructions,
      bookingWindowDays: ms.bookingWindowDays,
      documents: ms.documentRequirements.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        instruction: d.instruction,
        mandatory: d.mandatory,
        maxSizeMb: d.maxSizeMb,
        allowedTypes: d.allowedTypes,
      })),
      formSchema: ms.formSchema ? { id: ms.formSchema.id, version: ms.formSchema.version, schema: ms.formSchema.schema } : null,
    };
  }

  /** Active notices; portal-wide when no missionId is given [F11]. Expired notices drop out automatically. */
  @Get('notices')
  async notices(@Query('missionId') missionId?: string, @Query('limit') limit?: string) {
    const now = new Date();
    const rows = await this.prisma.notice.findMany({
      where: {
        missionId: missionId && /^[0-9a-f-]{36}$/i.test(missionId) ? missionId : null,
        startsAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { startsAt: 'desc' },
      take: Math.min(Number(limit) || 10, 50),
    });
    return rows.map((n) => ({ id: n.id, title: n.title, body: n.body, important: n.important, date: n.startsAt.toISOString().slice(0, 10) }));
  }

  /**
   * Public tracker [F13, BR-F13-01..03]: application number + applicant DOB + captcha.
   * Shows only the status and Mission. POST (not GET) so the date of birth never appears in a URL.
   */
  /** Receipt verification from the QR code [BR-A8-05, BR-A8-06]: masked name, status and Mission only. */
  @Get('verify/:token')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async verify(@Param('token') token: string) {
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(token)) throw notFound('This receipt could not be found.');
    const r = await this.prisma.receipt.findUnique({
      where: { qrToken: token },
      include: { application: { include: { mission: true, service: true, applicant: { include: { applicantProfile: true } } } } },
    });
    if (!r) throw notFound('This receipt could not be found.');
    const p = r.application.applicant.applicantProfile;
    const mask = (w: string) => (w.length <= 2 ? `${w[0]}*` : `${w[0]}${'*'.repeat(Math.min(3, w.length - 2))}${w[w.length - 1]}`);
    return {
      valid: r.status === 'VALID',
      receiptStatus: r.status,
      type: r.type === 'ACKNOWLEDGEMENT' ? 'Acknowledgement Receipt' : 'Appointment Receipt',
      applicationNo: r.application.applicationNo,
      applicant: [p?.firstName, p?.surname].filter(Boolean).flatMap((n) => String(n).split(/\s+/)).map(mask).join(' '),
      status: STATUS_LABEL[r.application.status],
      service: r.application.service.name,
      mission: r.application.mission.name,
      issuedOn: r.issuedAt.toISOString().slice(0, 10),
    };
  }

  @Post('public/track')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async track(@Body(new ZodPipe(trackSchema)) body: ReturnType<typeof trackSchema.parse>, @Client() client: ClientInfo) {
    const since = new Date(Date.now() - config.trackBlockMinutes * 60_000);
    const failures = await this.prisma.trackAttempt.count({ where: { ip: client.ip, success: false, at: { gt: since } } });
    if (failures >= config.trackMaxFailures) throw tooMany(`Too many unsuccessful attempts. Please try again in ${config.trackBlockMinutes} minutes.`);
    await this.captcha.verify(body.captchaId, body.captchaAnswer);

    const app = await this.prisma.application.findFirst({
      where: { applicationNo: body.applicationNo, deletedAt: null },
      include: { mission: true, applicant: { include: { applicantProfile: true } } },
    });
    const dob = parseDate(body.dob);
    const match = app && app.applicant.applicantProfile?.dob.toISOString().slice(0, 10) === dob;
    await this.prisma.trackAttempt.create({ data: { ip: client.ip, success: !!match } });
    if (!match || !app) throw notFound('No application matches this number and date of birth. Check both and try again.');
    return { applicationNo: app.applicationNo, status: app.status, statusLabel: STATUS_LABEL[app.status], mission: app.mission.name };
  }
}

@Module({ controllers: [PublicController] })
export class PublicModule {}
