import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { fromDateOnly, todayInSchool } from '../../common/dates.js';
import { ExamStatus, MarkSheetStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CalendarService } from '../calendar/calendar.service.js';
import { CLOSED } from '../calendar/calendar.logic.js';
import type { SaveGradeBandsDto, SaveRemarksDto } from './dto/exam.dto.js';
import { canReview, isAdmin, sectionName } from './exam-access.js';
import { ExamsService } from './exams.service.js';
import type { SectionResult, StudentExamResult } from './exams.types.js';
import { DEFAULT_BANDS, attendancePercent, paperMax, ranks, round2, studentScore, type Band } from './results.logic.js';

const num = (v: { toString(): string } | null) => (v === null ? null : Number(v));

@Injectable()
export class ResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exams: ExamsService,
    private readonly calendar: CalendarService,
  ) {}

  // ───────────── Grade bands ─────────────

  async bands(schoolId: string): Promise<{ bands: Band[]; isDefault: boolean }> {
    const rows = await this.prisma.gradeBand.findMany({ where: { schoolId }, orderBy: { minPercent: 'desc' } });
    return rows.length
      ? { bands: rows.map((r) => ({ label: r.label, minPercent: r.minPercent })), isDefault: false }
      : { bands: [...DEFAULT_BANDS], isDefault: true };
  }

  async saveBands(schoolId: string, dto: SaveGradeBandsDto) {
    const labels = dto.bands.map((b) => b.label.toUpperCase());
    if (new Set(labels).size !== labels.length) throw new BadRequestException('Each grade needs a different name');
    if (new Set(dto.bands.map((b) => b.minPercent)).size !== dto.bands.length) throw new BadRequestException('Two grades start at the same %');
    if (dto.bands.length && !dto.bands.some((b) => b.minPercent === 0)) throw new BadRequestException('The lowest grade must start at 0%');
    await this.prisma.$transaction([
      this.prisma.gradeBand.deleteMany({ where: { schoolId } }),
      this.prisma.gradeBand.createMany({ data: dto.bands.map((b) => ({ schoolId, label: b.label, minPercent: b.minPercent })) }),
    ]);
    return this.bands(schoolId);
  }

  // ───────────── One section ─────────────

  /** Every subject of a section side by side, with totals, grades and rank. */
  async section(user: AuthUser, examId: string, classId: string): Promise<SectionResult> {
    const exam = await this.exams.find(user, examId);
    const cls = await this.prisma.class.findFirst({
      where: { id: classId, schoolId: user.schoolId },
      select: { id: true, section: true, gradeId: true, grade: { select: { name: true } }, classTeacherId: true, classTeacher: { select: { id: true, name: true } }, subjects: { select: { subjectId: true, teacherId: true, teacher: { select: { id: true, name: true } } } } },
    });
    if (!cls) throw new NotFoundException('Section not found');
    const teaches = cls.subjects.some((s) => s.teacherId === user.id);
    if (!isAdmin(user) && cls.classTeacherId !== user.id && !teaches) throw new ForbiddenException("You don't teach in this section");

    const [sheets, students, remarks, { bands }] = await Promise.all([
      this.prisma.markSheet.findMany({
        where: { schoolId: user.schoolId, examId, classId },
        select: {
          id: true,
          status: true,
          note: true,
          paper: { select: { theoryMax: true, practicalMax: true, subject: { select: { id: true, name: true } } } },
          marks: { select: { studentId: true, theory: true, practical: true, isAbsent: true } },
        },
      }),
      this.prisma.student.findMany({
        where: { schoolId: user.schoolId, classId, status: 'ACTIVE' },
        select: { id: true, rollNo: true, name: true, admissionNo: true },
        orderBy: [{ rollNo: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
      }),
      this.prisma.examRemark.findMany({ where: { schoolId: user.schoolId, examId, student: { classId } }, select: { studentId: true, remark: true } }),
      this.bands(user.schoolId),
    ]);
    if (!sheets.length) throw new NotFoundException('This exam has no subjects for this section');
    sheets.sort((a, b) => a.paper.subject.name.localeCompare(b.paper.subject.name));

    const papers = sheets.map((s) => ({ theoryMax: Number(s.paper.theoryMax), practicalMax: num(s.paper.practicalMax) }));
    const markMaps = sheets.map(
      (s) => new Map(s.marks.map((m) => [m.studentId, { theory: num(m.theory), practical: num(m.practical), isAbsent: m.isAbsent }])),
    );
    const remarkMap = new Map(remarks.map((r) => [r.studentId, r.remark]));
    const scored = students.map((st) => {
      const marks = markMaps.map((m) => m.get(st.id));
      return { st, marks, score: studentScore(papers, marks, exam.passPercent, bands) };
    });
    const rankMap = ranks(scored.map((s) => ({ id: s.st.id, total: s.score.total, complete: s.score.complete })));
    const complete = scored.filter((s) => s.score.complete);

    return {
      exam: { id: exam.id, name: exam.name, kind: exam.kind, status: exam.status, passPercent: exam.passPercent, countsInResult: exam.countsInResult },
      class: { id: cls.id, name: sectionName(cls), gradeId: cls.gradeId, classTeacher: cls.classTeacher },
      canReview: canReview(user, cls),
      bands,
      subjects: sheets.map((s, i) => ({
        sheetId: s.id,
        subjectId: s.paper.subject.id,
        name: s.paper.subject.name,
        theoryMax: papers[i].theoryMax,
        practicalMax: papers[i].practicalMax,
        max: paperMax(papers[i]),
        status: s.status,
        note: s.note,
        teacher: cls.subjects.find((x) => x.subjectId === s.paper.subject.id)?.teacher ?? null,
      })),
      students: scored.map(({ st, marks, score }) => ({
        ...st,
        marks: marks.map((m, i) => (m ? { ...m, total: score.subjects[i].total, grade: score.subjects[i].grade } : null)),
        total: score.total,
        max: score.max,
        percent: score.percent,
        grade: score.grade,
        result: score.result,
        rank: rankMap.get(st.id) ?? null,
        remark: remarkMap.get(st.id) ?? null,
      })),
      summary: {
        students: students.length,
        complete: complete.length,
        passed: complete.filter((s) => s.score.result === 'PASS').length,
        failed: complete.filter((s) => s.score.result === 'FAIL').length,
        average: complete.length ? round2(complete.reduce((a, s) => a + (s.score.percent ?? 0), 0) / complete.length) : null,
        highest: complete.length ? Math.max(...complete.map((s) => s.score.percent ?? 0)) : null,
      },
    };
  }

  async saveRemarks(user: AuthUser, examId: string, classId: string, dto: SaveRemarksDto) {
    const { exam, cls } = await this.reviewTarget(user, examId, classId);
    if (exam.status === ExamStatus.PUBLISHED && !isAdmin(user)) throw new ConflictException('Results are published');
    const ids = dto.remarks.map((r) => r.studentId);
    const valid = await this.prisma.student.count({ where: { schoolId: user.schoolId, classId: cls.id, id: { in: ids } } });
    if (valid !== new Set(ids).size) throw new BadRequestException('Some students are not in this section');
    await this.prisma.$transaction([
      this.prisma.examRemark.deleteMany({ where: { schoolId: user.schoolId, examId, studentId: { in: ids } } }),
      this.prisma.examRemark.createMany({
        data: dto.remarks.filter((r) => r.remark).map((r) => ({ schoolId: user.schoolId, examId, studentId: r.studentId, remark: r.remark! })),
      }),
    ]);
    return { saved: ids.length };
  }

  /** Approves every submitted subject of a section at once. */
  async approveAll(user: AuthUser, examId: string, classId: string) {
    const { exam } = await this.reviewTarget(user, examId, classId);
    if (exam.status !== ExamStatus.OPEN) throw new ConflictException('This exam is not open for marks');
    const { count } = await this.prisma.markSheet.updateMany({
      where: { schoolId: user.schoolId, examId, classId, status: MarkSheetStatus.SUBMITTED },
      data: { status: MarkSheetStatus.APPROVED, reviewedById: user.id, reviewedAt: new Date(), note: null },
    });
    return { approved: count };
  }

  private async reviewTarget(user: AuthUser, examId: string, classId: string) {
    const exam = await this.exams.find(user, examId);
    const cls = await this.prisma.class.findFirst({ where: { id: classId, schoolId: user.schoolId }, select: { id: true, classTeacherId: true } });
    if (!cls) throw new NotFoundException('Section not found');
    if (!canReview(user, cls)) throw new ForbiddenException('Only the class teacher or a school admin can do this');
    return { exam, cls };
  }

  // ───────────── One student ─────────────

  /** Published results of a student, newest first. */
  async student(user: AuthUser, studentId: string): Promise<StudentExamResult[]> {
    const student = await this.prisma.student.findFirst({ where: { id: studentId, schoolId: user.schoolId }, select: { id: true } });
    if (!student) throw new NotFoundException('Student not found');
    const sheets = await this.prisma.markSheet.findMany({
      where: { schoolId: user.schoolId, exam: { status: ExamStatus.PUBLISHED }, marks: { some: { studentId } } },
      select: { examId: true, classId: true },
      distinct: ['examId', 'classId'],
    });
    const out: StudentExamResult[] = [];
    for (const { examId, classId } of sheets) {
      const [r, exam] = await Promise.all([
        this.section({ ...user, roles: ['SCHOOL_ADMIN'] }, examId, classId),
        this.prisma.exam.findUniqueOrThrow({ where: { id: examId }, select: { startDate: true, publishedAt: true } }),
      ]);
      const row = r.students.find((s) => s.id === studentId);
      if (!row) continue;
      out.push({
        exam: { id: r.exam.id, name: r.exam.name, kind: r.exam.kind, countsInResult: r.exam.countsInResult, startDate: exam.startDate ? fromDateOnly(exam.startDate) : null, publishedAt: exam.publishedAt?.toISOString() ?? null },
        class: { id: r.class.id, name: r.class.name },
        subjects: r.subjects.map((s, i) => ({ name: s.name, total: row.marks[i]?.total ?? null, max: s.max, grade: row.marks[i]?.grade ?? null, isAbsent: row.marks[i]?.isAbsent ?? false })),
        total: row.total,
        max: row.max,
        percent: row.percent,
        grade: row.grade,
        result: row.result,
        rank: row.rank,
        outOf: r.summary.complete,
        remark: row.remark,
      });
    }
    return out.sort((a, b) => (b.exam.publishedAt ?? '').localeCompare(a.exam.publishedAt ?? ''));
  }

  // ───────────── Export ─────────────

  /**
   * Rows for the print shop: one per student, plain columns. `scope` is one section, one class
   * (all its sections) or the whole exam.
   */
  async exportRows(user: AuthUser, examId: string, scope: { classId?: string; gradeId?: string }) {
    const exam = await this.exams.find(user, examId);
    const where = { schoolId: user.schoolId, examId, ...(scope.classId ? { classId: scope.classId } : {}), ...(scope.gradeId ? { class: { gradeId: scope.gradeId } } : {}) };
    const sheets = await this.prisma.markSheet.findMany({ where, select: { status: true, classId: true, class: { select: { classTeacherId: true } } } });
    if (!sheets.length) throw new NotFoundException('Nothing to export for this choice');
    if (!isAdmin(user)) {
      const own = scope.classId && sheets.every((s) => s.class.classTeacherId === user.id);
      if (!own) throw new ForbiddenException('Class teachers can export their own section; a school admin can export the rest');
    }
    const pending = sheets.filter((s) => s.status !== MarkSheetStatus.APPROVED).length;
    if (exam.status !== ExamStatus.PUBLISHED && pending) throw new ConflictException(`${pending} of ${sheets.length} mark sheets aren't approved yet`);

    const classIds = [...new Set(sheets.map((s) => s.classId))];
    const sections = await Promise.all(classIds.map((id) => this.section({ ...user, roles: ['SCHOOL_ADMIN'] }, examId, id)));
    const order = await this.prisma.class.findMany({ where: { id: { in: classIds } }, select: { id: true, section: true, grade: { select: { displayOrder: true } } } });
    const rank = new Map(order.map((c) => [c.id, c.grade.displayOrder * 1000 + c.section.charCodeAt(0)]));
    sections.sort((a, b) => rank.get(a.class.id)! - rank.get(b.class.id)!);

    const studentIds = sections.flatMap((s) => s.students.map((x) => x.id));
    const details = await this.prisma.student.findMany({
      where: { id: { in: studentIds } },
      select: { id: true, dob: true, guardians: { select: { relation: true, name: true } } },
    });
    const info = new Map(details.map((d) => [d.id, d]));
    const attendance = await this.attendance(user.schoolId, exam, sections);

    // Subject columns: every subject in scope; theory/practical only where some paper has practical.
    const subjects = new Map<string, { name: string; practical: boolean }>();
    for (const s of sections) for (const sub of s.subjects) {
      const cur = subjects.get(sub.subjectId);
      subjects.set(sub.subjectId, { name: sub.name, practical: (cur?.practical ?? false) || sub.practicalMax !== null });
    }
    const subjectCols = [...subjects.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));

    const header = ['Class', 'Section', 'Roll No', 'Admission No', 'Student name', "Father's name", "Mother's name", 'Date of birth'];
    for (const [, s] of subjectCols) {
      if (s.practical) header.push(`${s.name} Theory`, `${s.name} Practical`);
      header.push(`${s.name} Marks`, `${s.name} Max`, `${s.name} Grade`);
    }
    header.push('Total', 'Max total', 'Percentage', 'Grade', 'Rank', 'Result', 'Attendance %', 'Class teacher remark');

    const rows: (string | number | null)[][] = [];
    for (const sec of sections) {
      const [gradeName, section] = [sec.class.name.slice(0, sec.class.name.lastIndexOf('-')), sec.class.name.slice(sec.class.name.lastIndexOf('-') + 1)];
      for (const st of sec.students) {
        const d = info.get(st.id);
        const guardian = (rel: string) => d?.guardians.find((g) => g.relation === rel)?.name ?? null;
        const row: (string | number | null)[] = [gradeName, section, st.rollNo, st.admissionNo, st.name, guardian('FATHER'), guardian('MOTHER'), d?.dob ? fromDateOnly(d.dob) : null];
        for (const [subjectId, s] of subjectCols) {
          const i = sec.subjects.findIndex((x) => x.subjectId === subjectId);
          const m = i >= 0 ? st.marks[i] : null;
          const ab = m?.isAbsent ? 'AB' : null;
          if (s.practical) row.push(ab ?? m?.theory ?? null, ab ?? m?.practical ?? null);
          row.push(ab ?? m?.total ?? null, i >= 0 ? sec.subjects[i].max : null, m?.grade ?? null);
        }
        row.push(st.total, st.max, st.percent, st.grade, st.rank, st.result === 'PASS' ? 'Pass' : st.result === 'FAIL' ? 'Fail' : null, attendance.get(st.id) ?? null, st.remark);
        rows.push(row);
      }
    }
    return { exam, header, rows };
  }

  /** Attendance % from the start of the year to the exam's last day (or today), skipping closed days. */
  private async attendance(schoolId: string, exam: { academicYearId: string; endDate: Date | null }, sections: SectionResult[]) {
    const year = await this.prisma.academicYear.findUniqueOrThrow({ where: { id: exam.academicYearId }, select: { startDate: true, endDate: true } });
    const from = fromDateOnly(year.startDate);
    const today = todayInSchool();
    const yearEnd = fromDateOnly(year.endDate);
    const to = exam.endDate ? fromDateOnly(exam.endDate) : today < yearEnd ? today : yearEnd;
    const out = new Map<string, number | null>();
    for (const gradeId of new Set(sections.map((s) => s.class.gradeId))) {
      const closed = (await this.calendar.specialDays(schoolId, exam.academicYearId, from, to, gradeId)).filter((d) => CLOSED.includes(d.status)).map((d) => new Date(`${d.date}T00:00:00Z`));
      const ids = sections.filter((s) => s.class.gradeId === gradeId).flatMap((s) => s.students.map((x) => x.id));
      const rows = await this.prisma.attendance.groupBy({
        by: ['studentId', 'status'],
        where: { schoolId, studentId: { in: ids }, date: { gte: year.startDate, lte: new Date(`${to}T00:00:00Z`), notIn: closed } },
        _count: true,
      });
      const counts = new Map<string, { PRESENT: number; ABSENT: number; LATE: number; HALF_DAY: number }>();
      for (const r of rows) {
        const c = counts.get(r.studentId) ?? { PRESENT: 0, ABSENT: 0, LATE: 0, HALF_DAY: 0 };
        if (r.status !== 'LEAVE') c[r.status] += r._count;
        counts.set(r.studentId, c);
      }
      for (const id of ids) out.set(id, counts.has(id) ? attendancePercent(counts.get(id)!) : null);
    }
    return out;
  }
}
