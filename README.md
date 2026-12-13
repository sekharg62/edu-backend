# edu-backend

School management API — NestJS 12 + Prisma 7 + Supabase Postgres.

## Setup

```bash
npm install            # also runs `prisma generate`
cp .env.example .env   # fill in DB credentials (URL-encode special chars in the password)
npm run start:dev
```

- API: http://localhost:3000/api/v1
- Health: http://localhost:3000/api/v1/health
- Swagger: http://localhost:3000/docs (not in production)

## Database

| Script | What it does |
| --- | --- |
| `npm run db:migrate` | Create + apply a migration from `prisma/schema.prisma` (dev) |
| `npm run db:deploy` | Apply pending migrations (prod/CI) |
| `npm run db:generate` | Regenerate the Prisma client |
| `npm run db:studio` | Open Prisma Studio |

`DATABASE_URL` (transaction pooler, port 6543) is used by the app; `DIRECT_URL` (session pooler, port 5432) is used by the Prisma CLI for migrations.

## Structure

```
prisma/schema.prisma     data model (School, User, AcademicYear, ClassSection, Student)
src/config/              env validation
src/prisma/              global PrismaService
src/modules/<feature>/   feature modules (health, …)
src/generated/prisma/    generated client (git-ignored)
```
