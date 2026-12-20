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
| POST | `/users` | SCHOOL_ADMIN | Add a staff login with roles (SCHOOL_ADMIN, TEACHER, FINANCE) |
| GET | `/users` | SCHOOL_ADMIN | List (paging, `search`, `role`) |
| GET | `/users/:id` | SCHOOL_ADMIN | One user in your school |
| PATCH | `/users/:id` | SCHOOL_ADMIN | Update name, email, roles, password |
| DELETE | `/users/:id` | SCHOOL_ADMIN | Delete a login (not yourself, not the last admin) |
| POST | `/teachers` | SCHOOL_ADMIN | Add a teacher (stored in `users` with the TEACHER role; `isAdmin` also grants SCHOOL_ADMIN) |
| GET | `/teachers` | SCHOOL_ADMIN | List teachers (paging, `search` on name / mobile / employee code) |
| GET | `/teachers/:id` | SCHOOL_ADMIN | One teacher in your school |
| PATCH | `/teachers/:id` | SCHOOL_ADMIN | Update details, mobile, password, admin access |
| DELETE | `/teachers/:id` | SCHOOL_ADMIN | Delete a teacher (not yourself, not the last admin); 204 |
| GET | `/academic-years`, `/academic-years/current` | signed in | Years (newest first); the current one (404 if none) |
| POST, PATCH, DELETE | `/academic-years[/:id]` | SCHOOL_ADMIN | Add / edit / delete a year; `isCurrent: true` makes it current (the first year always is) |
| GET | `/grades` | signed in | Classes the school offers (Nursery … 12), in order |
| POST, PATCH, DELETE | `/grades[/:id]` | SCHOOL_ADMIN | Add / rename / delete a class (delete only without sections) |
| PUT | `/grades/order` | SCHOOL_ADMIN | Reorder: send every grade id in the new order |
| GET | `/subjects` | signed in | Subjects |
| POST, PATCH, DELETE | `/subjects[/:id]` | SCHOOL_ADMIN | Add / edit / delete a subject (delete only when unused) |
| GET | `/classes?academicYearId=&gradeId=&mine=` | signed in | Sections of a year (default current); `mine=true` = where I teach |
| GET | `/classes/:id` | signed in | A section with its subjects and their teachers |
| POST, PATCH, DELETE | `/classes[/:id]` | SCHOOL_ADMIN | Add a section (grade + letter, class teacher, room), edit, delete (only without students) |
| POST | `/classes/:id/subjects` | SCHOOL_ADMIN | Add a subject to the section, optionally with its teacher |
| PATCH, DELETE | `/classes/:id/subjects/:entryId` | SCHOOL_ADMIN | Change / clear the subject's teacher (timetable follows); remove the subject and its slots |
| POST | `/classes/:id/subjects/copy` | SCHOOL_ADMIN | Copy subjects (and optionally teachers) from another section |
| GET | `/students?classId=&gradeId=&status=&search=` | signed in | Paged students with guardians; search covers name, admission no, guardian mobile |
| GET | `/students/:id` | signed in | One student with guardians |
| POST | `/students` | SCHOOL_ADMIN | Register a student with 1–4 guardians (exactly one primary) |
| PATCH | `/students/:id` | SCHOOL_ADMIN | Update; sending `guardians` replaces the list |
| DELETE | `/students/:id` | SCHOOL_ADMIN | Delete (blocked if fee records exist: set status LEFT instead) |
| GET | `/periods` | signed in | Bell timings in time order |
| POST, PATCH, DELETE | `/periods[/:id]` | SCHOOL_ADMIN | Add / edit / delete a period or break (no overlaps) |
| GET | `/timetable?classId=` | signed in | A section's week |
| GET | `/timetable/me`, `/timetable/teacher/:id` | signed in / SCHOOL_ADMIN | A teacher's week (current year) |
| GET | `/timetable/school` | signed in | Every section's week (current year), for the whole-school view |
| PUT | `/timetable/slots` | SCHOOL_ADMIN | Set a section's day + period to a subject; its teacher is used; 409 if that teacher is busy |
| GET | `/attendance/register?classId=&date=` | admin or class teacher | A section's register on a day (students + marks + who took it) |
| PUT | `/attendance/register` | admin or class teacher | Save the whole register (create or replace); teachers only today/yesterday |
| GET | `/attendance/day?date=` | SCHOOL_ADMIN | Whole school on a day: per-section counts, absentees with guardian contact |
| GET | `/attendance/classes/:id/month?month=` | admin or class teacher | Monthly register, one mark string per student |
| GET | `/attendance/students/:id/month?month=` | signed in | A student's month + current-year totals |
| GET | `/calendar?academicYearId=&from=&to=` | signed in | Holidays, event days and weekly offs of a range (default: current year) |
| POST / PATCH / DELETE | `/calendar/events(/:id)` | SCHOOL_ADMIN | Add, change or delete a calendar entry (409 `ATTENDANCE_TAKEN` → resend with `confirm: true`) |
| GET / PUT / DELETE | `/calendar/weekly-off-rules(/:id)` | GET signed in, others SCHOOL_ADMIN | Weekly offs from a date |
| DELETE | `/timetable/slots/:id` | SCHOOL_ADMIN | Clear a slot |
| GET / POST | `/fees/heads` | admin or FINANCE | Fee heads (school's own list) |
| PATCH / DELETE | `/fees/heads/:id` | admin or FINANCE | Edit or turn off / delete (409 if already charged) |
| GET / PUT | `/fees/structure?academicYearId=` | admin or FINANCE | Class × fee head amounts (whole grid) |
| GET | `/fees/students/search?q=` | admin or FINANCE | Find a student to collect from |
| GET | `/fees/students/:id/account` · `/summary` | admin or FINANCE | Open dues + receipts · due/overdue/paid figures |
| GET / PUT | `/fees/students/:id/settings` | admin or FINANCE | Optional heads and own amounts |
| POST | `/fees/dues/generate` | admin or FINANCE | Create a month's dues (`preview: true` to count only); safe to repeat |
| PATCH / DELETE | `/fees/dues/:id` | admin or FINANCE | Concession / waive / restore (with reason) · delete a mistaken due |
| GET | `/fees/outstanding` | admin or FINANCE | Who owes what, with totals |
| POST | `/fees/receipts` | admin or FINANCE | Collect a payment (idempotency key); numbered `2026-27/00001` |
| GET | `/fees/receipts/:id` | admin or FINANCE | Receipt for printing |
| POST | `/fees/receipts/:id/cancel` | admin or FINANCE | Cancel with a reason (never deleted) |
| GET | `/fees/collections?from=&to=` | admin or FINANCE | Money received by mode and day |
| GET / POST | `/exams` | staff · admin (class tests: their teacher) | List exams · create a school exam (draft) or class test |
| GET / PATCH / DELETE | `/exams/:id` | staff · admin or class-test creator | Exam with papers and sections |
| PUT | `/exams/:id/papers` | admin | Max marks per class and subject |
| POST | `/exams/:id/open` · `/publish` · `/unpublish` | admin | Status changes (publish needs every sheet approved) |
| GET | `/exams/:id/progress` · `/sections/:classId` | staff | Sheet statuses · section results with ranks |
| GET | `/exams/:id/export?format=xlsx\|csv` | admin, class teacher (own section) | Results for the print shop |
| GET / PUT | `/mark-sheets/mine` · `/:id` · `/:id/marks` | teacher | Marks entry |
| POST | `/mark-sheets/:id/submit` · `/approve` · `/send-back` | teacher · class teacher | Approval flow |
| GET / POST | `/mark-sheets/:id/template` · `/upload` | teacher | Excel/CSV template and upload preview |
| GET / PUT | `/grade-bands` | staff · admin | Grade scale |
| GET | `/results/students/:id` | staff | A student's published results |

Auth uses `@nestjs/authentication` (JWT bearer, scrypt password hashing) and `@nestjs/authorization` (`SchoolAdminPolicy`). Users are loaded from the database on every request, so role changes apply immediately. Set `JWT_SECRET` (32+ bytes) in `.env`.

## Database

| Script | What it does |
| --- | --- |
| `npm run db:migrate` | Create + apply a migration from `prisma/schema.prisma` (dev) |
| `npm run db:deploy` | Apply pending migrations (prod/CI) |
| `npm run db:generate` | Regenerate the Prisma client |
| `npm run db:studio` | Open Prisma Studio |
| `npm run db:seed` | Rebuild the demo school `DEMO-GVPS` (staff, classes, timetable, students, calendar, exams) |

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
