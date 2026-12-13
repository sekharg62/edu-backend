import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Prisma CLI (migrate, db push, studio) uses the session-mode pooler.
    // The running app uses DATABASE_URL (transaction pooler) via PrismaService.
    url: env('DIRECT_URL'),
  },
});
