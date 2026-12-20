import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Demo data for development: `npm run db:seed` (or `npx prisma db seed`)
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Prisma CLI (migrate, db push, studio) uses the session-mode pooler.
    // The running app uses DATABASE_URL (transaction pooler) via PrismaService.
    url: env('DIRECT_URL'),
  },
});
