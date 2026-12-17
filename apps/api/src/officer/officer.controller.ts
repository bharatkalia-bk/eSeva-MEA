import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { approveSchema, noteSchema, objectionSchema, rejectSchema } from '@eseva/shared';
import type { z } from 'zod';
import { AuthModule } from '../auth/auth.controller.js';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/session.service.js';
import { Client, ZodPipe, type ClientInfo } from '../common/http.js';
import { OfficerService } from './officer.service.js';

/** Mission Officer API (PRD §9.4 "Officer"). Role guard + assignment check on every route. */
@Controller('officer')
@UseGuards(AuthGuard)
@Roles('OFFICER')
export class OfficerController {
  constructor(private readonly officer: OfficerService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() u: AuthUser) {
    return this.officer.dashboard(u.userId);
  }

  @Get('applications')
  queue(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    return this.officer.queue(u.userId, q);
  }

  /** Also moves ASSIGNED / RESUBMITTED to UNDER_SCRUTINY [BR-O3-01]. */
  @Get('applications/:id')
  open(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Client() c: ClientInfo) {
    return this.officer.open(u.userId, id, c);
  }

  @Post('applications/:id/objection')
  @HttpCode(200)
  objection(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(objectionSchema)) b: z.output<typeof objectionSchema>, @Client() c: ClientInfo) {
    return this.officer.objection(u.userId, id, { ...b, internalRemarks: b.internalRemarks || undefined }, c);
  }

  @Post('applications/:id/approve')
  @HttpCode(200)
  approve(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(approveSchema)) b: z.output<typeof approveSchema>, @Client() c: ClientInfo) {
    return this.officer.approve(u.userId, id, { remarks: b.remarks || undefined, internalRemarks: b.internalRemarks || undefined }, c);
  }

  @Post('applications/:id/reject')
  @HttpCode(200)
  reject(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(rejectSchema)) b: z.output<typeof rejectSchema>, @Client() c: ClientInfo) {
    return this.officer.reject(u.userId, id, { ...b, internalRemarks: b.internalRemarks || undefined }, c);
  }

  @Post('applications/:id/notes')
  note(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(noteSchema)) b: z.output<typeof noteSchema>, @Client() c: ClientInfo) {
    return this.officer.note(u.userId, id, b.text, c);
  }

  @Get('appointments')
  appointments(@CurrentUser() u: AuthUser, @Query('date') date?: string) {
    return this.officer.appointments(u.userId, date);
  }

  /** QR scanned by a logged-in officer: open the review page if the application is theirs [BR-O4-07]. */
  @Get('verify/:token')
  async verify(@CurrentUser() u: AuthUser, @Param('token') token: string) {
    return this.officer.verifyTarget(u.userId, token);
  }

  @Get('standard-remarks')
  remarks() {
    return this.officer.standardRemarks();
  }

  @Get('rejection-reasons')
  reasons() {
    return this.officer.rejectionReasons();
  }
}

@Module({ imports: [AuthModule], controllers: [OfficerController], providers: [OfficerService] })
export class OfficerModule {}
