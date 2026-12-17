import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthModule } from '../auth/auth.controller.js';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/session.service.js';
import { Client, ZodPipe, type ClientInfo } from '../common/http.js';
import { Throttle } from '../common/throttle.js';
import { BookingService } from './booking.service.js';

const slotSchema = z.object({ slotStart: z.string().datetime({ message: 'Choose a time slot.' }) });

/** Public availability (PRD §9.4 Booking). No personal data. */
@Controller('missions')
export class AvailabilityController {
  constructor(private readonly booking: BookingService) {}

  @Get(':id/availability')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  availability(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.booking.availability(id);
  }
}

@Controller()
@UseGuards(AuthGuard)
@Roles('APPLICANT')
export class BookingController {
  constructor(private readonly booking: BookingService) {}

  @Get('appointments')
  mine(@CurrentUser() u: AuthUser) {
    return this.booking.mine(u.userId);
  }

  @Get('applications/:id/appointment')
  current(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.booking.current(u.userId, id);
  }

  @Post('applications/:id/appointment')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  book(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(slotSchema)) b: z.infer<typeof slotSchema>, @Client() c: ClientInfo) {
    return this.booking.book(u.userId, id, b.slotStart, c);
  }

  @Put('applications/:id/appointment')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reschedule(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(slotSchema)) b: z.infer<typeof slotSchema>, @Client() c: ClientInfo) {
    return this.booking.reschedule(u.userId, id, b.slotStart, c);
  }

  @Delete('applications/:id/appointment')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Client() c: ClientInfo) {
    return this.booking.cancel(u.userId, id, c);
  }
}

@Module({ imports: [AuthModule], controllers: [AvailabilityController, BookingController], providers: [BookingService] })
export class BookingModule {}
