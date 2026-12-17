import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AuthModule } from '../auth/auth.controller.js';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/session.service.js';
import { Client, forbidden, notFound, unauthorized, ZodPipe, type ClientInfo } from '../common/http.js';
import { safeEqual } from '../common/crypto.js';
import { StorageService } from '../files/storage.service.js';
import { PrismaService } from '../prisma.service.js';
import { applicationPdf } from './application-pdf.js';
import { ApplicationsService } from './applications.service.js';

const createSchema = z.object({ missionServiceId: z.string().uuid('Choose a service'), formData: z.record(z.string(), z.unknown()).default({}) });
const formSchema = z.object({ formData: z.record(z.string(), z.unknown()), complete: z.boolean().optional() });
const submitSchema = z.object({ declaration: z.literal(true, { message: 'Tick the declaration to submit.' }) });

/** Applicant application endpoints (PRD §9.4). Only the applicant's own applications are reachable. */
@Controller('applications')
@UseGuards(AuthGuard)
@Roles('APPLICANT')
export class ApplicationsController {
  constructor(private readonly apps: ApplicationsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    return this.apps.list(u.userId, q);
  }

  @Get('applicant-data')
  applicantData(@CurrentUser() u: AuthUser) {
    return this.apps.applicantData(u.userId);
  }

  @Get('open-check')
  openCheck(@CurrentUser() u: AuthUser, @Query('missionServiceId', new ParseUUIDPipe()) missionServiceId: string) {
    return this.apps.openCheck(u.userId, missionServiceId);
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createSchema)) b: z.infer<typeof createSchema>, @Client() c: ClientInfo) {
    return this.apps.createDraft(u.userId, b.missionServiceId, b.formData, c);
  }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Query('working') working?: string) {
    return this.apps.detail(u.userId, id, { working: working === '1' });
  }

  @Put(':id/form')
  saveForm(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(formSchema)) b: z.infer<typeof formSchema>) {
    return this.apps.saveForm(u.userId, id, b.formData, { complete: b.complete });
  }

  @Post(':id/documents')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 4 * 1024 * 1024, files: 1 } }))
  upload(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body('requirementId') requirementId: string,
    @UploadedFile() file: { buffer: Buffer; originalname: string } | undefined,
    @Client() c: ClientInfo,
  ) {
    return this.apps.uploadDocument(u.userId, id, requirementId, file, c);
  }

  @Delete(':id/documents/:docId')
  deleteDocument(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Param('docId', new ParseUUIDPipe()) docId: string) {
    return this.apps.deleteDocument(u.userId, id, docId);
  }

  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(submitSchema)) b: z.infer<typeof submitSchema>, @Client() c: ClientInfo) {
    return this.apps.submit(u.userId, id, b.declaration, c);
  }

  /** Resubmit after an objection (PRD §7.11). */
  @Post(':id/resubmit')
  @HttpCode(200)
  resubmit(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(submitSchema)) b: z.infer<typeof submitSchema>, @Client() c: ClientInfo) {
    return this.apps.resubmit(u.userId, id, b.declaration, c);
  }

  @Delete(':id')
  remove(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Client() c: ClientInfo) {
    return this.apps.deleteDraft(u.userId, id, c);
  }

  @Get(':id/history')
  async history(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return (await this.apps.detail(u.userId, id)).timeline;
  }

  @Get(':id/pdf')
  async pdf(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Res() res: Response) {
    const detail = await this.apps.detail(u.userId, id);
    const pdf = await applicationPdf(detail);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${detail.applicationNo.replace(/\//g, '-')}.pdf"`);
    res.send(pdf);
  }
}

/**
 * Authorised file streaming (PRD §9.4 Files): the owner, or an officer of the Mission the file's
 * application belongs to. Files are never served from a public URL.
 */
@Controller('files')
@UseGuards(AuthGuard)
export class FilesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Get(':id')
  async get(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Query('download') download: string | undefined, @Res() res: Response) {
    const file = await this.prisma.storedFile.findUnique({
      where: { id },
      include: { documents: { include: { application: { select: { missionId: true, assignedOfficerId: true } } } } },
    });
    if (!file) throw notFound('File not found.');
    let allowed = file.ownerUserId === u.userId;
    if (!allowed && u.role === 'OFFICER') {
      const officer = await this.prisma.officerProfile.findUnique({ where: { userId: u.userId } });
      allowed = !!officer && file.documents.some((d) => d.application.missionId === officer.missionId);
    }
    if (!allowed) throw forbidden('You cannot open this file.');
    const data = await this.storage.get(file.storedName);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(data.length));
    res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${file.originalName.replace(/"/g, '')}"`);
    res.send(data);
  }
}

/** Vercel Cron (vercel.json): daily draft reminders and clean-up [BR-A4-08]. Protected by CRON_SECRET. */
@Controller('cron')
export class CronController {
  constructor(private readonly apps: ApplicationsService) {}

  @Get('drafts')
  async drafts(@Req() req: Request) {
    const secret = process.env.CRON_SECRET;
    const given = String(req.headers.authorization ?? '').replace(/^Bearer /, '');
    if (!secret || !given || !safeEqual(given, secret)) throw unauthorized('Not allowed.');
    return this.apps.cleanUpDrafts();
  }
}

@Module({
  imports: [AuthModule],
  controllers: [ApplicationsController, FilesController, CronController],
  providers: [ApplicationsService],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
