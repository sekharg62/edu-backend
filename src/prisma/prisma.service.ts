import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { type Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { EnvironmentVariables } from '../config/env.validation.js';

/**
 * Fields never returned by default. Read them explicitly where needed:
 * `prisma.user.findFirst({ omit: { passwordHash: false } })`.
 */
const globalOmit = {
  user: { passwordHash: true },
} as const satisfies Prisma.GlobalOmitConfig;

type ClientOptions = Prisma.PrismaClientOptions & { omit: typeof globalOmit };

@Injectable()
export class PrismaService
  extends PrismaClient<ClientOptions>
  implements OnModuleInit, OnModuleDestroy
{
  constructor(config: ConfigService<EnvironmentVariables, true>) {
    // Runtime traffic goes through Supabase's transaction-mode pooler
    const adapter = new PrismaPg({
      connectionString: config.get('DATABASE_URL', { infer: true }),
    });
    super({ adapter, omit: globalOmit });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
