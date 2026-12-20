import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { fromDateOnly, toDateOnly } from '../../common/dates.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ExamKind, ExamStatus, MarkSheetStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { CreateExamDto, ExamListQueryDto, SavePapersDto, UpdateExamDto } from './dto/exam.dto.js';
import { canEnter, canManageExam, isAdmin, sectionName } from './exam-access.js';
import type { ExamDetail, ExamProgress, ExamSummary, SheetCounts, TestOption } from './exams.types.js';

type Year = { id: string; startDate: Date; endDate: Date };

const EMPTY_COUNTS = (): SheetCounts => ({ total: 0, DRAFT: 0, SUBMITTED: 0, SENT_BACK: 0, APPROVED: 0 });
const num = (v: { toString(): string } | null) => (v === null ? null : Number(v));
const date = (d: Date | null) => (d ? fromDateOnly(d) : null);

@Injectable()
export class ExamsService {
  constructor(private readonly prisma: PrismaService) {}

  // ───────────── Reading ─────────────

  async list(user: AuthUser, q: ExamListQueryDto): Promise<ExamSummary[]> {
    const year = await this.year(user.schoolId, q.academicYearId);
    const exams = await this.prisma.exam.findMany({
      where: {
        schoolId: user.schoolId,
        academicYearId: year.id,
        kind: q.kind,
        status: q.status ?? (isAdmin(user) ? undefined : { not: ExamStatus.DRAFT }),
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        papers: { select: { subject: { select: { name: true } } }, distinct: ['subjectId'] },
      },
      orderBy: [{ startDate: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    });
    const counts = await this.sheetCounts(user.schoolId, exams.map((e) => e.id));
    return exams.map((e) => ({
      ...this.summary(e, user),
      subjects: e.kind === ExamKind.CLASS_TEST ? e.papers.map((p) => p.subject.name) : [],
      progress: counts.get(e.id) ?? EMPTY_COUNTS(),
    }));
  }

  async get(user: AuthUser, id: string): Promise<ExamDetail> {
    const exam = await this.find(user, id);
    const papers = await this.prisma.examPaper.findMany({
      where: { schoolId: user.schoolId, examId: id },
      include: {
        grade: { select: { id: true, name: true, displayOrder: true } },
        subject: { select: { id: true, name: true } },
        sheets: { select: { _count: { select: { marks: true } } } },
      },
    });
    papers.sort((a, b) => a.grade.displayOrder - b.grade.displayOrder || a.subject.name.localeCompare(b.subject.name));
    const counts = await this.sheetCounts(user.schoolId, [id]);
    return {
      ...this.summary(exam, user),
      subjects: [],
      progress: counts.get(id) ?? EMPTY_COUNTS(),
      papers: papers.map((p) => ({
        id: p.id,
        grade: { id: p.grade.id, name: p.grade.name },
        subject: p.subject,
        theoryMax: Number(p.theoryMax),
        practicalMax: num(p.practicalMax),
        date: date(p.date),
        sections: p.sheets.length,
        hasMarks: p.sheets.some((s) => s._count.marks > 0),
      })),
    };
  }

  /** Every section × subject sheet with its status, for the admin's progress board. */
  async progress(user: AuthUser, id: string): Promise<ExamProgress> {
    const exam = await this.find(user, id);
    if (exam.kind === ExamKind.SCHOOL_EXAM && exam.status === ExamStatus.OPEN) await this.syncSheets(user.schoolId, exam);
    const sheets = await this.prisma.markSheet.findMany({
      where: { schoolId: user.schoolId, examId: id },
      select: {
        id: true,
        status: true,
        note: true,
        _count: { select: { marks: true } },
        paper: { select: { subject: { select: { id: true, name: true } } } },
        class: {
          select: {
            id: true,
            section: true,
            grade: { select: { name: true, displayOrder: true } },
            classTeacher: { select: { id: true, name: true } },
            subjects: { select: { subjectId: true, teacher: { select: { id: true, name: true } } } },
            _count: { select: { students: { where: { status: 'ACTIVE' } } } },
          },
        },
      },
    });
    const sections = new Map<string, ExamProgress['sections'][number] & { order: number }>();
    const subjects = new Map<string, { id: string; name: string }>();
    for (const s of sheets) {
      const c = s.class;
      const subject = s.paper.subject;
      subjects.set(subject.id, subject);
      let row = sections.get(c.id);
      if (!row) {
        row = { classId: c.id, name: sectionName(c), classTeacher: c.classTeacher, students: c._count.students, sheets: [], order: c.grade.displayOrder };
        sections.set(c.id, row);
      }
      row.sheets.push({
        id: s.id,
        subjectId: subject.id,
        status: s.status,
        note: s.note,
        teacher: c.subjects.find((x) => x.subjectId === subject.id)?.teacher ?? null,
        entered: s._count.marks,
      });
    }
    return {
      subjects: [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name)),
      sections: [...sections.values()]
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
        .map(({ order: _o, ...r }) => r),
    };
  }

  /** Sections × subjects this user can set a class test for (admins: all of them). */
  async testOptions(user: AuthUser): Promise<TestOption[]> {
    const year = await this.year(user.schoolId);
    const rows = await this.prisma.classSubject.findMany({
      where: {
        schoolId: user.schoolId,
        class: { academicYearId: year.id },
        ...(isAdmin(user) ? {} : { OR: [{ teacherId: user.id }, { teacherId: null, class: { classTeacherId: user.id } }] }),
      },
      select: {
        subject: { select: { id: true, name: true } },
        class: { select: { id: true, section: true, gradeId: true, grade: { select: { name: true, displayOrder: true } } } },
      },
    });
    return rows
      .sort((a, b) => a.subject.name.localeCompare(b.subject.name) || a.class.grade.displayOrder - b.class.grade.displayOrder || a.class.section.localeCompare(b.class.section))
      .map((r) => ({ subject: r.subject, class: { id: r.class.id, name: sectionName(r.class), gradeId: r.class.gradeId } }));
  }

  // ───────────── Writing ─────────────

  async create(user: AuthUser, dto: CreateExamDto): Promise<ExamDetail> {
    if (dto.kind === ExamKind.SCHOOL_EXAM && !isAdmin(user)) throw new ForbiddenException('Only a school admin can set a school exam. Create a class test instead.');
    if (dto.countsInResult && dto.kind === ExamKind.CLASS_TEST && !isAdmin(user)) throw new ForbiddenException('Only a school admin can make a class test count in results');
    const year = await this.year(user.schoolId, dto.academicYearId);
    this.checkDates(year, dto.startDate ?? null, dto.endDate ?? null);

    if (dto.kind === ExamKind.SCHOOL_EXAM) {
      const exam = await this.prisma.exam.create({
        data: {
          schoolId: user.schoolId,
          academicYearId: year.id,
          name: dto.name,
          kind: ExamKind.SCHOOL_EXAM,
          countsInResult: dto.countsInResult ?? true,
          passPercent: dto.passPercent ?? 33,
          startDate: toDateOnly(dto.startDate ?? null),
          endDate: toDateOnly(dto.endDate ?? null),
          createdById: user.id,
        },
      });
      return this.get(user, exam.id);
    }

    // Class test: open straight away, one sheet per chosen section.
    const classes = await this.prisma.class.findMany({
      where: { schoolId: user.schoolId, academicYearId: year.id, id: { in: dto.classIds! } },
      select: { id: true, gradeId: true, classTeacherId: true, section: true, grade: { select: { name: true } }, subjects: { where: { subjectId: dto.subjectId! }, select: { teacherId: true } } },
    });
    if (classes.length !== dto.classIds!.length) throw new BadRequestException('Choose sections from this academic year');
    for (const c of classes) {
      if (!c.subjects.length) throw new BadRequestException(`${sectionName(c)} doesn't have this subject`);
      if (!canEnter(user, { teacherId: c.subjects[0].teacherId, classTeacherId: c.classTeacherId }))
        throw new ForbiddenException(`You don't teach this subject in ${sectionName(c)}`);
    }
    const startDate = dto.startDate ?? null;
    const exam = await this.prisma.$transaction(async (tx) => {
      const e = await tx.exam.create({
        data: {
          schoolId: user.schoolId,
          academicYearId: year.id,
          name: dto.name,
          kind: ExamKind.CLASS_TEST,
          status: ExamStatus.OPEN,
          countsInResult: dto.countsInResult ?? false,
          passPercent: dto.passPercent ?? 33,
          startDate: toDateOnly(startDate),
          endDate: toDateOnly(dto.endDate ?? startDate),
          createdById: user.id,
        },
      });
      for (const gradeId of new Set(classes.map((c) => c.gradeId))) {
        const paper = await tx.examPaper.create({
          data: { schoolId: user.schoolId, examId: e.id, gradeId, subjectId: dto.subjectId!, theoryMax: dto.theoryMax!, practicalMax: dto.practicalMax ?? null, date: toDateOnly(startDate) },
        });
        await tx.markSheet.createMany({
          data: classes.filter((c) => c.gradeId === gradeId).map((c) => ({ schoolId: user.schoolId, examId: e.id, paperId: paper.id, classId: c.id })),
        });
      }
      return e;
    });
    return this.get(user, exam.id);
  }

  async update(user: AuthUser, id: string, dto: UpdateExamDto): Promise<ExamDetail> {
    const exam = await this.find(user, id);
    this.assertManage(user, exam);
    if (dto.countsInResult !== undefined && dto.countsInResult !== exam.countsInResult && !isAdmin(user))
      throw new ForbiddenException('Only a school admin can change whether this counts in results');
    if (exam.status === ExamStatus.PUBLISHED && (dto.passPercent !== undefined || dto.theoryMax !== undefined || dto.practicalMax !== undefined))
      throw new ConflictException('Results are published. Unpublish them first to change marks or the pass mark.');
    const year = await this.year(user.schoolId, exam.academicYearId);
    const startDate = dto.startDate !== undefined ? dto.startDate : date(exam.startDate);
    const endDate = dto.endDate !== undefined ? dto.endDate : date(exam.endDate);
    this.checkDates(year, startDate, endDate);

    if (exam.kind === ExamKind.CLASS_TEST && (dto.theoryMax !== undefined || dto.practicalMax !== undefined || dto.startDate !== undefined)) {
      const papers = await this.prisma.examPaper.findMany({ where: { schoolId: user.schoolId, examId: id } });
      await this.checkMaxFitsMany(
        user.schoolId,
        papers.map((p) => ({ id: p.id, theoryMax: dto.theoryMax ?? Number(p.theoryMax), practicalMax: dto.practicalMax !== undefined ? dto.practicalMax : num(p.practicalMax) })),
      );
      await this.prisma.examPaper.updateMany({
        where: { schoolId: user.schoolId, examId: id },
        data: { theoryMax: dto.theoryMax, practicalMax: dto.practicalMax, date: dto.startDate !== undefined ? toDateOnly(dto.startDate) : undefined },
      });
    }

    const updated = await this.prisma.exam.update({
      where: { id },
      data: {
        name: dto.name,
        passPercent: dto.passPercent,
        countsInResult: dto.countsInResult,
        startDate: toDateOnly(startDate),
        endDate: toDateOnly(endDate),
      },
    });
    if (updated.kind === ExamKind.SCHOOL_EXAM && updated.status !== ExamStatus.DRAFT) await this.syncCalendar(user, updated);
    return this.get(user, id);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const exam = await this.find(user, id);
    this.assertManage(user, exam);
    const marks = await this.prisma.mark.count({ where: { schoolId: user.schoolId, sheet: { examId: id } } });
    if (marks && !isAdmin(user)) throw new ConflictException('Marks have been entered. Ask a school admin to delete this test.');
    if (exam.status === ExamStatus.PUBLISHED) throw new ConflictException('Results are published. Unpublish them first.');
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.delete({ where: { id } });
      if (exam.calendarEventId) await tx.calendarEvent.deleteMany({ where: { id: exam.calendarEventId, schoolId: user.schoolId } });
    });
  }

  /** Replaces a school exam's papers. Papers with marks can be changed but not removed or shrunk below a mark. */
  async savePapers(user: AuthUser, id: string, dto: SavePapersDto): Promise<ExamDetail> {
    const exam = await this.find(user, id);
    if (exam.kind !== ExamKind.SCHOOL_EXAM) throw new BadRequestException('Change a class test from its edit form');
    if (exam.status === ExamStatus.PUBLISHED) throw new ConflictException('Results are published. Unpublish them first.');
    const key = (p: { gradeId: string; subjectId: string }) => `${p.gradeId}:${p.subjectId}`;
    if (new Set(dto.papers.map(key)).size !== dto.papers.length) throw new BadRequestException('Each subject can only be listed once per class');

    const year = await this.year(user.schoolId, exam.academicYearId);
    for (const p of dto.papers) if (p.date) this.checkDates(year, p.date, p.date);
    const [grades, subjects] = await Promise.all([
      this.prisma.grade.count({ where: { schoolId: user.schoolId, id: { in: [...new Set(dto.papers.map((p) => p.gradeId))] } } }),
      this.prisma.subject.count({ where: { schoolId: user.schoolId, id: { in: [...new Set(dto.papers.map((p) => p.subjectId))] } } }),
    ]);
    if (grades !== new Set(dto.papers.map((p) => p.gradeId)).size || subjects !== new Set(dto.papers.map((p) => p.subjectId)).size)
      throw new BadRequestException('Choose classes and subjects from your school');

    const existing = await this.prisma.examPaper.findMany({
      where: { schoolId: user.schoolId, examId: id },
      include: { subject: { select: { name: true } }, grade: { select: { name: true } }, sheets: { select: { _count: { select: { marks: true } } } } },
    });
    const wanted = new Map(dto.papers.map((p) => [key(p), p]));
    const removed = existing.filter((p) => !wanted.has(key(p)));
    const blocked = removed.find((p) => p.sheets.some((s) => s._count.marks > 0));
    if (blocked) throw new ConflictException(`Class ${blocked.grade.name} ${blocked.subject.name} already has marks, so it can't be removed`);
    // Only papers that really change are written. One query checks every lowered maximum
    // against the marks already entered, and one statement updates all changed papers
    // (one round trip per paper was too slow through the Supabase pooler).
    const byKey = new Map(existing.map((p) => [key(p), p]));
    const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    const changed: { id: string; theoryMax: number; practicalMax: number | null; date: string | null }[] = [];
    const created: Prisma.ExamPaperCreateManyInput[] = [];
    for (const p of dto.papers) {
      const old = byKey.get(key(p));
      const next = { theoryMax: p.theoryMax, practicalMax: p.practicalMax ?? null, date: p.date ?? null };
      if (!old) {
        created.push({ schoolId: user.schoolId, examId: id, gradeId: p.gradeId, subjectId: p.subjectId, ...next, date: toDateOnly(next.date) });
      } else if (
        num(old.theoryMax) !== next.theoryMax ||
        num(old.practicalMax) !== next.practicalMax ||
        (old.date ? fromDateOnly(old.date) : null) !== next.date
      ) {
        changed.push({ id: old.id, ...next });
      }
    }
    await this.checkMaxFitsMany(
      user.schoolId,
      changed.filter((c) => {
        const old = existing.find((e) => e.id === c.id)!;
        return c.theoryMax < Number(old.theoryMax) || (old.practicalMax !== null && (c.practicalMax === null || c.practicalMax < Number(old.practicalMax)));
      }),
    );

    if (removed.length || created.length || changed.length) {
      await this.prisma.$transaction([
        this.prisma.examPaper.deleteMany({ where: { schoolId: user.schoolId, id: { in: removed.map((p) => p.id) } } }),
        this.prisma.examPaper.createMany({ data: created }),
        this.prisma.$executeRaw`
          UPDATE exam_papers p
          SET theory_max = v.theory_max, practical_max = v.practical_max, date = v.date
          FROM unnest(
            ${changed.map((c) => c.id)}::uuid[],
            ${changed.map((c) => c.theoryMax)}::numeric[],
            ${changed.map((c) => c.practicalMax)}::numeric[],
            ${changed.map((c) => c.date)}::date[]
          ) AS v(id, theory_max, practical_max, date)
          WHERE p.id = v.id AND p.school_id = ${user.schoolId}::uuid`,
      ]);
    }
    if (exam.status === ExamStatus.OPEN) await this.syncSheets(user.schoolId, exam);
    return this.get(user, id);
  }

  /** DRAFT → OPEN: teachers get their sheets and the dates go on the school calendar. */
  async open(user: AuthUser, id: string): Promise<ExamDetail> {
    const exam = await this.find(user, id);
    if (exam.status !== ExamStatus.DRAFT) throw new ConflictException('This exam is already open');
    const papers = await this.prisma.examPaper.count({ where: { schoolId: user.schoolId, examId: id } });
    if (!papers) throw new BadRequestException('Add at least one subject with maximum marks first');
    const opened = await this.prisma.exam.update({ where: { id }, data: { status: ExamStatus.OPEN } });
    const sheets = await this.syncSheets(user.schoolId, opened);
    if (!sheets) {
      await this.prisma.exam.update({ where: { id }, data: { status: ExamStatus.DRAFT } });
      throw new BadRequestException("None of the chosen classes has sections with these subjects in this year. Check Classes & sections.");
    }
    await this.syncCalendar(user, opened);
    return this.get(user, id);
  }

  /** OPEN → PUBLISHED once every sheet is approved. */
  async publish(user: AuthUser, id: string): Promise<ExamDetail> {
    const exam = await this.find(user, id);
    this.assertManage(user, exam);
    if (exam.status !== ExamStatus.OPEN) throw new ConflictException(exam.status === ExamStatus.PUBLISHED ? 'Already published' : 'Open the exam for marks first');
    const counts = (await this.sheetCounts(user.schoolId, [id])).get(id) ?? EMPTY_COUNTS();
    const pending = counts.total - counts.APPROVED;
    if (!counts.total || pending) throw new ConflictException(`${pending} of ${counts.total} mark sheets aren't approved yet`);
    await this.prisma.exam.update({ where: { id }, data: { status: ExamStatus.PUBLISHED, publishedAt: new Date() } });
    return this.get(user, id);
  }

  async unpublish(user: AuthUser, id: string): Promise<ExamDetail> {
    const exam = await this.find(user, id);
    if (!isAdmin(user)) throw new ForbiddenException('Only a school admin can unpublish results');
    if (exam.status !== ExamStatus.PUBLISHED) throw new ConflictException('This exam is not published');
    await this.prisma.exam.update({ where: { id }, data: { status: ExamStatus.OPEN, publishedAt: null } });
    return this.get(user, id);
  }

  // ───────────── Helpers ─────────────

  /** An exam this user may see (teachers don't see drafts). */
  async find(user: AuthUser, id: string) {
    const exam = await this.prisma.exam.findFirst({
      where: { id, schoolId: user.schoolId },
      include: { createdBy: { select: { id: true, name: true } } },
    });
    if (!exam || (exam.status === ExamStatus.DRAFT && !isAdmin(user))) throw new NotFoundException('Exam not found');
    return exam;
  }

  private assertManage(user: AuthUser, exam: { kind: ExamKind; createdById: string | null }) {
    if (!canManageExam(user, exam)) throw new ForbiddenException('Only a school admin or the teacher who set this test can change it');
  }

  /** Creates the missing sheets of an open school exam: one per section that studies each paper's subject. */
  async syncSheets(schoolId: string, exam: { id: string; academicYearId: string }): Promise<number> {
    const papers = await this.prisma.examPaper.findMany({ where: { schoolId, examId: exam.id }, select: { id: true, gradeId: true, subjectId: true } });
    if (!papers.length) return 0;
    const classes = await this.prisma.class.findMany({
      where: { schoolId, academicYearId: exam.academicYearId, gradeId: { in: papers.map((p) => p.gradeId) } },
      select: { id: true, gradeId: true, subjects: { select: { subjectId: true } } },
    });
    const data = papers.flatMap((p) =>
      classes
        .filter((c) => c.gradeId === p.gradeId && c.subjects.some((s) => s.subjectId === p.subjectId))
        .map((c) => ({ schoolId, examId: exam.id, paperId: p.id, classId: c.id })),
    );
    if (data.length) await this.prisma.markSheet.createMany({ data, skipDuplicates: true });
    return this.prisma.markSheet.count({ where: { schoolId, examId: exam.id } });
  }

  /** Keeps a school exam's dates on the school calendar as a note (no effect on attendance). */
  private async syncCalendar(user: AuthUser, exam: { id: string; name: string; academicYearId: string; startDate: Date | null; endDate: Date | null; calendarEventId: string | null }) {
    if (!exam.startDate) {
      if (exam.calendarEventId) {
        await this.prisma.$transaction([
          this.prisma.exam.update({ where: { id: exam.id }, data: { calendarEventId: null } }),
          this.prisma.calendarEvent.deleteMany({ where: { id: exam.calendarEventId, schoolId: user.schoolId } }),
        ]);
      }
      return;
    }
    const data = { title: exam.name, startDate: exam.startDate, endDate: exam.endDate ?? exam.startDate, description: 'Exam (added from Exams)' };
    const existing = exam.calendarEventId
      ? await this.prisma.calendarEvent.findFirst({ where: { id: exam.calendarEventId, schoolId: user.schoolId } })
      : null;
    if (existing) {
      await this.prisma.calendarEvent.update({ where: { id: existing.id }, data });
      return;
    }
    const event = await this.prisma.calendarEvent.create({
      data: { ...data, schoolId: user.schoolId, academicYearId: exam.academicYearId, type: 'INFO', createdById: user.id },
    });
    await this.prisma.exam.update({ where: { id: exam.id }, data: { calendarEventId: event.id } });
  }

  /** Refuses a new maximum that some entered mark is already above. */
  /** One query for many papers: refuses if any entered mark is above its paper's new maximum. */
  private async checkMaxFitsMany(schoolId: string, papers: { id: string; theoryMax: number; practicalMax: number | null }[]) {
    if (!papers.length) return;
    const [over] = await this.prisma.$queryRaw<{ student: string; subject: string }[]>`
      SELECT st.name AS student, sub.name AS subject
      FROM unnest(
        ${papers.map((p) => p.id)}::uuid[],
        ${papers.map((p) => p.theoryMax)}::numeric[],
        ${papers.map((p) => p.practicalMax)}::numeric[]
      ) AS v(paper_id, theory_max, practical_max)
      JOIN mark_sheets ms ON ms.paper_id = v.paper_id AND ms.school_id = ${schoolId}::uuid
      JOIN marks m ON m.sheet_id = ms.id
      JOIN students st ON st.id = m.student_id
      JOIN exam_papers p ON p.id = v.paper_id
      JOIN subjects sub ON sub.id = p.subject_id
      WHERE m.theory > v.theory_max
         OR (v.practical_max IS NULL AND m.practical IS NOT NULL)
         OR m.practical > v.practical_max
      LIMIT 1`;
    if (over)
      throw new ConflictException(
        `${over.student} already has ${over.subject} marks above the new maximum. Change those marks first.`,
      );
  }

  private checkDates(year: Year, start: string | null, end: string | null) {
    if (end && !start) throw new BadRequestException('Add a start date too');
    if (start && end && end < start) throw new BadRequestException('The end date is before the start date');
    const from = fromDateOnly(year.startDate);
    const to = fromDateOnly(year.endDate);
    for (const d of [start, end]) if (d && (d < from || d > to)) throw new BadRequestException(`Dates must be inside the academic year (${from} to ${to})`);
  }

  async year(schoolId: string, id?: string): Promise<Year> {
    const year = await this.prisma.academicYear.findFirst({
      where: id ? { id, schoolId } : { schoolId, isCurrent: true },
      select: { id: true, startDate: true, endDate: true },
    });
    if (!year) throw id ? new NotFoundException('Academic year not found') : new BadRequestException('Set a current academic year first');
    return year;
  }

  private async sheetCounts(schoolId: string, examIds: string[]): Promise<Map<string, SheetCounts>> {
    if (!examIds.length) return new Map();
    const rows = await this.prisma.markSheet.groupBy({ by: ['examId', 'status'], where: { schoolId, examId: { in: examIds } }, _count: true });
    const out = new Map<string, SheetCounts>();
    for (const r of rows) {
      const c = out.get(r.examId) ?? EMPTY_COUNTS();
      c[r.status as MarkSheetStatus] = r._count;
      c.total += r._count;
      out.set(r.examId, c);
    }
    return out;
  }

  private summary(
    e: { id: string; name: string; kind: ExamKind; status: ExamStatus; countsInResult: boolean; passPercent: number; startDate: Date | null; endDate: Date | null; academicYearId: string; publishedAt: Date | null; createdById: string | null; createdBy: { id: string; name: string } | null },
    user: AuthUser,
  ) {
    return {
      id: e.id,
      academicYearId: e.academicYearId,
      name: e.name,
      kind: e.kind,
      status: e.status,
      countsInResult: e.countsInResult,
      passPercent: e.passPercent,
      startDate: date(e.startDate),
      endDate: date(e.endDate),
      publishedAt: e.publishedAt?.toISOString() ?? null,
      createdBy: e.createdBy,
      canManage: canManageExam(user, e),
    };
  }
}

