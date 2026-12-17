import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ApplicationsModule } from './applications/applications.controller.js';
import { WorkflowModule } from './applications/workflow.service.js';
import { AuthModule } from './auth/auth.controller.js';
import { CaptchaModule } from './captcha/captcha.service.js';
import { AuditModule } from './common/audit.service.js';
import { RateLimitGuard } from './common/throttle.js';
import { DashboardModule } from './dashboard/dashboard.controller.js';
import { DevModule } from './dev/dev.controller.js';
import { HealthController } from './health.controller.js';
import { StorageModule } from './files/storage.service.js';
import { MailModule } from './mail/mail.service.js';
import { BookingModule } from './booking/booking.controller.js';
import { OfficerModule } from './officer/officer.controller.js';
import { ReceiptModule } from './receipts/receipt.service.js';
import { PrismaModule } from './prisma.service.js';
import { ProfileModule } from './profile/profile.controller.js';
import { PublicModule } from './public/public.controller.js';

@Module({
  imports: [PrismaModule, AuditModule, MailModule, CaptchaModule, AuthModule, PublicModule, ProfileModule, DashboardModule, StorageModule, WorkflowModule, ReceiptModule, ApplicationsModule, OfficerModule, BookingModule, DevModule],
  controllers: [HealthController],
  // Default 120 requests/min/IP; auth and tracker routes set tighter limits with @Throttle
  providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
})
export class AppModule {}
