# AGENTS.md

## NestJS

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

The official NestJS agent skills are installed with `npx @nestjs/skills add --agent all`, which also updates them: the mistakes agents make in Nest apps, with recipes checked on the released packages. An agent loads a skill when a task matches it.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Sign-in: [`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md). Permissions: [`@nestjs/authorization`](https://docs.nestjs.com/security/authorization.md). Rate limiting: [`@nestjs/throttler`](https://docs.nestjs.com/security/rate-limiting.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Email: [`@nestjs/mail`](https://docs.nestjs.com/application/mail.md). Files, S3 included: [`@nestjs/storage`](https://docs.nestjs.com/application/file-storage.md). Translations: [`@nestjs/i18n`](https://docs.nestjs.com/application/i18n.md).
- Retries, timeouts and circuit breakers: [`@nestjs/resilience`](https://docs.nestjs.com/reliability/resilience.md).
- Idempotency keys: [`@nestjs/idempotency`](https://docs.nestjs.com/reliability/idempotency.md). Transactional outbox: [`@nestjs/outbox`](https://docs.nestjs.com/reliability/outbox.md). Sending and receiving webhooks: [`@nestjs/webhooks`](https://docs.nestjs.com/http/webhooks.md).
- Queues: [`@nestjs/bullmq`](https://docs.nestjs.com/application/queues.md). Scheduled jobs: [`@nestjs/schedule`](https://docs.nestjs.com/application/task-scheduling.md).
- Running a scheduled job on one instance, and locks: [`@nestjs/locks`](https://docs.nestjs.com/reliability/locks.md). Processes that take days: [`@nestjs/workflows`](https://docs.nestjs.com/reliability/workflows.md).
- Language models, tools and agents: [`@nestjs/ai`](https://docs.nestjs.com/ai/overview.md). MCP servers: [`@nestjs/mcp`](https://docs.nestjs.com/mcp/overview.md).

Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

`NodeAdapter` from `@nestjs/platform-node` is the fastest HTTP adapter, ahead of Fastify (https://docs.nestjs.com/http/performance.md).

A route handler can return a web `Response`, a `ReadableStream` or an async generator, and Nest streams it as it's produced (https://docs.nestjs.com/http/streaming-responses.md).

Nest's packages are ESM only, and this project is ESM too: relative imports end in `.js`, `__dirname` doesn't exist (use `import.meta.dirname`), and tests run on Vitest, so mocks are `vi.fn()`, not `jest.fn()`.

In this project, `src/main.ts` creates the app and listens on `PORT` (3000 by default), `src/app.module.ts` is the root module that imports the others, `src/prisma` holds the global `PrismaService`, and `src/modules/health` exposes `GET /api/v1/health`. Unit tests sit beside the code as `*.spec.ts` and the e2e test is in `test/`; Vitest runs them (`npm test`, `npm run test:e2e`).

When a task says how to test, follow it. When it says nothing, cover the behaviour you change with focused tests rather than adding broad e2e suites.

## This project

- Database: Prisma 7 + Supabase Postgres. Schema in `prisma/schema.prisma`, CLI config in `prisma.config.ts` (uses `DIRECT_URL`); the app connects with `DATABASE_URL` through `@prisma/adapter-pg` in `src/prisma/prisma.service.ts`. Generated client lives in `src/generated/prisma` (git-ignored).
- Tables: `School`, `User` (roles: SCHOOL_ADMIN, TEACHER, FINANCE, any combination; teachers are users, no separate table), `AcademicYear`, `Grade` (the classes a school offers: Nursery … 12, with `displayOrder`), `Class` (a section of a grade in a year: grade + `section` letter, class teacher, room), `Subject`, `ClassSubject` (teacher per subject per section), `Student` (current section), `Guardian` (1–4 per student, one `isPrimary`), `Period` (bell timings, `isBreak`), `TimetableEntry` (section + day + period → subject, teacher copied from `ClassSubject`), `Attendance` (one row per student per day, `remark`), `AttendanceSession` (one per section per day: register taken, by whom), `Material` (NOTE | HOMEWORK), exams: `Exam` (SCHOOL_EXAM | CLASS_TEST, DRAFT → OPEN → PUBLISHED), `ExamPaper` (exam × grade × subject max marks), `MarkSheet` (paper × section, DRAFT | SUBMITTED | SENT_BACK | APPROVED), `Mark` (sheet × student), `ExamRemark`, `GradeBand`, and fees: `FeeHead` (school's own fee types + schedule), `FeeStructure` (year × grade × head amount), `StudentFeeHead` (optional heads / own amount per student), `FeeDue` (one charge: student × head × period), `FeeReceipt` + `FeeReceiptLine` (a payment over one or more dues; cancelled, never deleted), `FeeReceiptCounter` (gap-free receipt numbers per year), and the calendar: `WeeklyOffRule` (weekly offs from `effectiveFrom`) and `CalendarEvent` (HOLIDAY | EVENT_DAY | WORKING_DAY | INFO, a date range, optional `gradeIds`). Days are worked out in `modules/calendar/calendar.logic.ts`, never stored; attendance asks `CalendarService.dayFor()` before saving.
- Grade, Class, ClassSubject, Student, Guardian, Period and TimetableEntry link with composite `[schoolId, id]` foreign keys, so a row can never point at another school's row. Prisma can't null just the teacher column of such a link, so before deleting a teacher clear `classTeacherId` / `teacherId` with `updateMany` in the same transaction (see `TeachersService.remove`). Nested creates through these links must not pass `schoolId` again (Prisma takes it from the parent).
- `withFriendlyErrors()` in `src/common/prisma-errors.ts` turns duplicate (P2002) and still-in-use (P2003) errors into 409s with a readable message.
- Every table has `schoolId`; always scope queries by it. Money is `Int` paise (`amountPaise`), never floats. Calendar dates are `@db.Date`.
- Some rules live only in SQL (see the `v1_academics_attendance_exams_fees` migration): one current academic year per school, valid guardian mobile. The `classes_students_timetable` migration adds: a teacher can't be in two sections in the same period, one primary guardian per student, period end after start. The `fees` migration adds: discount ≤ amount, paid ≤ amount − discount, amounts > 0, cancel fields set together. Keep `FeeDue.paidPaise`/`status` in step with receipt lines inside one transaction, with the dues locked `FOR UPDATE` (see `FeeReceiptsService`). The `exams_results` migration adds: marks ≥ 0, absent ⇒ no marks, paper max > 0, publish/submit timestamps in step with status; marks ≤ max and who may enter/approve are checked in `modules/exams` (`exam-access.ts`). Large `createMany` through the Supabase pooler is very slow: batch ~200 rows.
- `prisma migrate dev` stops to ask questions in a non-interactive shell; generate SQL with `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, put it in a new `prisma/migrations/<timestamp>_<name>/migration.sql`, then `prisma migrate deploy`.
- Feature modules go in `src/modules/<name>/`.
- Demo data: `npm run db:seed` runs `prisma/seed.ts` (via `tsx`), which rebuilds only the `DEMO-GVPS` school (login mobile 9000000001, password Demo@1234). Dummy data goes in the seed, never in a migration.
- Auth: `@nestjs/authentication` global guard (every route needs a token unless `@Public()`) with `JwtAuthProvider`; `@nestjs/authorization` global guard (every route needs `@Can(...)`, `@Can.Anyone()` or `@Public()`). `SchoolAdminPolicy.manage` = SCHOOL_ADMIN role; `FinancePolicy.manage` = SCHOOL_ADMIN or FINANCE (all of `/fees`); `TeachingStaffPolicy.view` = SCHOOL_ADMIN or TEACHER (student, attendance and timetable reads). Use `deleteStaff()` (`modules/users/delete-staff.ts`) to delete any staff account.
- Take `schoolId` from `@CurrentUser()`, never from the request body or params.
- `PrismaService` omits `user.passwordHash` by default; ask for it with `omit: { passwordHash: false }` only where a password is checked.
- Every new table's migration must `ENABLE ROW LEVEL SECURITY` (Supabase exposes `public` via its REST API).
