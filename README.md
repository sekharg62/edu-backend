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

## API

All routes are under `/api/v1`. Every route needs `Authorization: Bearer <token>` unless marked public.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/schools/register` | public (5/min) | Create a school + its first SCHOOL_ADMIN, returns a token |
| GET | `/schools/code-availability?code=` | public | Is a school code free? |
| POST | `/auth/login` | public (5/min) | School code + mobile + password → token |
| GET | `/auth/me` | signed in | Current user |
| GET | `/schools/me` | signed in | Current user's school |
| PATCH | `/schools/me` | SCHOOL_ADMIN | Update school details |
| POST | `/users` | SCHOOL_ADMIN | Add a teacher/admin to your school |
| GET | `/users` | SCHOOL_ADMIN | List (paging, `search`, `role`) |
| GET | `/users/:id` | SCHOOL_ADMIN | One user in your school |
| PATCH | `/users/:id` | SCHOOL_ADMIN | Update name, email, roles, password |
| POST | `/teachers` | SCHOOL_ADMIN | Add a teacher (stored in `users` with the TEACHER role; `isAdmin` also grants SCHOOL_ADMIN) |
| GET | `/teachers` | SCHOOL_ADMIN | List teachers (paging, `search` on name / mobile / employee code) |
| GET | `/teachers/:id` | SCHOOL_ADMIN | One teacher in your school |
| PATCH | `/teachers/:id` | SCHOOL_ADMIN | Update details, mobile, password, admin access |
| DELETE | `/teachers/:id` | SCHOOL_ADMIN | Delete a teacher (not yourself, not the last admin); 204 |

Auth uses `@nestjs/authentication` (JWT bearer, scrypt password hashing) and `@nestjs/authorization` (`SchoolAdminPolicy`). Users are loaded from the database on every request, so role changes apply immediately. Set `JWT_SECRET` (32+ bytes) in `.env`.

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
prisma/schema.prisma     data model (school, users, classes, students, attendance, exams, fees)
src/config/              env validation
src/prisma/              global PrismaService
src/modules/<feature>/   auth, schools, users, health
src/common/              validators, pagination, Prisma error filter
src/generated/prisma/    generated client (git-ignored)
```
