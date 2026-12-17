import { Global, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    // Small pool: on Vercel every warm function instance holds its own connections
    super({
      adapter: new PrismaPg(
        { connectionString: process.env.DATABASE_URL, max: process.env.VERCEL ? 3 : 10 },
        // Own schema, same as migrations (prisma.config.ts)
        { schema: process.env.DB_SCHEMA || 'eseva' },
      ),
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
