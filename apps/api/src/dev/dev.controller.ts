import { Controller, Get, Module, Query } from '@nestjs/common';
import { config } from '../config.js';
import { notFound } from '../common/http.js';
import { PrismaService } from '../prisma.service.js';

/**
 * Development outbox: lets testers read activation codes and other emails when no SMTP server
 * is configured (replaces Mailpit on Vercel). Only answers when ENABLE_DEV_OUTBOX=true;
 * it is off by default in production (DECISIONS.md D17).
 */
@Controller('dev')
export class DevController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('outbox')
  async outbox(@Query('to') to?: string) {
    if (!config.devOutbox) throw notFound();
    const rows = await this.prisma.emailLog.findMany({
      where: to ? { to: to.toLowerCase() } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return rows.map((r) => ({ id: r.id, to: r.to, event: r.event, subject: r.subject, body: r.body, status: r.status, at: r.createdAt.toISOString() }));
  }
}

@Module({ controllers: [DevController] })
export class DevModule {}
