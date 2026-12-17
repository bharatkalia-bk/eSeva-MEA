import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.controller.js';
import { CaptchaModule } from './captcha/captcha.service.js';
import { AuditModule } from './common/audit.service.js';
import { RateLimitGuard } from './common/throttle.js';
import { DevModule } from './dev/dev.controller.js';
import { HealthController } from './health.controller.js';
import { MailModule } from './mail/mail.service.js';
import { PrismaModule } from './prisma.service.js';
import { PublicModule } from './public/public.controller.js';

@Module({
  imports: [PrismaModule, AuditModule, MailModule, CaptchaModule, AuthModule, PublicModule, DevModule],
  controllers: [HealthController],
  // Default 120 requests/min/IP; auth and tracker routes set tighter limits with @Throttle
  providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
})
export class AppModule {}
