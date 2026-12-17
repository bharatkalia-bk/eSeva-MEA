import { Controller, Get } from '@nestjs/common';
import { APPLICATION_STATUSES } from '@eseva/shared';

@Controller()
export class HealthController {
  /** GET /api/v1/health – liveness check used by Vercel and the web app. */
  @Get('health')
  health() {
    return {
      status: 'ok',
      service: 'eseva-api',
      time: new Date().toISOString(),
      statuses: APPLICATION_STATUSES.length,
    };
  }
}
