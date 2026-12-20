import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { fromDateOnly } from '../../common/dates.js';
import { ExamStatus, MarkSheetStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { SaveMarksDto } from './dto/exam.dto.js';
import { canEnter, canReview, isAdmin, sectionName } from './exam-access.js';
import { ExamsService } from './exams.service.js';
import type { MarkSheetView, ReviewListItem, SheetCounts, SheetListItem } from './exams.types.js';
import { isMarkComplete, markError } from './results.logic.js';

const num = (v: { toString(): string } | null) => (v === null ? null : Number(v));
const SHEET_INCLUDE = {
  exam: { select: { id: true, name: true, kind: true, status: true, passPercent: true, startDate: true } },
  paper: { select: { theoryMax: true, practicalMax: true, date: true, subjectId: true, subject: { select: { id: true, name: true } } } },
  class: {
    select: {
      id: true,
      section: true,
      grade: { select: { name: true } },
      classTeacherId: true,
      classTeacher: { select: { id: true, name: true } },
      subjects: { select: { subjectId: true, teacherId: true, teacher: { select: { id: true, name: true } } } },
    },
  },
  submittedBy: { select: { id: true, name: true } },
  reviewedBy: { select: { id: true, name: true } },
} as const;

@Injectable()
export class MarkSheetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exams: ExamsService,
  ) {}

  /** The sheets a teacher fills in, and the sections they review as class teacher, for open exams. */
  async mine(user: AuthUser, academicYearId?: string): Promise<{ entry: SheetListItem[]; review: ReviewListItem[] }> {
    const year = await this.exams.year(user.schoolId, academicYearId);
    const examWhere = { academicYearId: year.id, status: { not: ExamStatus.DRAFT } };
    const entrySheets = await this.prisma.markSheet.findMany({
      where: {
        schoolId: user.schoolId,
        exam: examWhere,
        OR: [
          { class: { subjects: { some: { teacherId: user.id } } } },
          { class: { classTeacherId: user.id } },
        ],
      },
      include: { ...SHEET_INCLUDE, _count: { select: { marks: true } } },
    });
    const mine = entrySheets.filter((s) => {
      const teacherId = s.class.subjects.find((x) => x.subjectId === s.paper.subjectId)?.teacherId ?? null;
      return teacherId === user.id || (!teacherId && s.class.classTeacherId === user.id);
    });
    const studentCounts = await this.studentCounts(user.schoolId, [...new Set(mine.map((s) => s.classId))]);
    const statusOrder: Record<MarkSheetStatus, number> = { SENT_BACK: 0, DRAFT: 1, SUBMITTED: 2, APPROVED: 3 };
    const entry = mine
      .map((s) => ({
        id: s.id,
        status: s.status,
        note: s.note,
        exam: { id: s.exam.id, name: s.exam.name, kind: s.exam.kind, status: s.exam.status, startDate: s.exam.startDate ? fromDateOnly(s.exam.startDate) : null },
        class: { id: s.class.id, name: sectionName(s.class) },
        subject: s.paper.subject,
        paperDate: s.paper.date ? fromDateOnly(s.paper.date) : null,
        entered: s._count.marks,
        students: studentCounts.get(s.classId) ?? 0,
        updatedAt: s.updatedAt.toISOString(),
      }))
      .sort((a, b) => (a.exam.status === ExamStatus.PUBLISHED ? 1 : 0) - (b.exam.status === ExamStatus.PUBLISHED ? 1 : 0) || statusOrder[a.status] - statusOrder[b.status] || a.exam.name.localeCompare(b.exam.name) || a.class.name.localeCompare(b.class.name));

    const reviewRows = await this.prisma.markSheet.groupBy({
      by: ['examId', 'classId', 'status'],
      where: { schoolId: user.schoolId, exam: examWhere, class: { classTeacherId: user.id } },
      _count: true,
    });
    const groups = new Map<string, { examId: string; classId: string; counts: SheetCounts }>();
    for (const r of reviewRows) {
      const k = `${r.examId}:${r.classId}`;
      const g = groups.get(k) ?? { examId: r.examId, classId: r.classId, counts: { total: 0, DRAFT: 0, SUBMITTED: 0, SENT_BACK: 0, APPROVED: 0 } };
      g.counts[r.status] += r._count;
      g.counts.total += r._count;
      groups.set(k, g);
    }
    const [examRows, classRows] = await Promise.all([
      this.prisma.exam.findMany({ where: { id: { in: [...groups.values()].map((g) => g.examId) } }, select: { id: true, name: true, kind: true, status: true } }),
      this.prisma.class.findMany({ where: { id: { in: [...groups.values()].map((g) => g.classId) } }, select: { id: true, section: true, grade: { select: { name: true } } } }),
    ]);
    const examMap = new Map(examRows.map((e) => [e.id, e]));
    const classMap = new Map(classRows.map((c) => [c.id, { id: c.id, name: sectionName(c) }]));
    const review = [...groups.values()]
      .map((g) => ({ exam: examMap.get(g.examId)!, class: classMap.get(g.classId)!, counts: g.counts }))
      .sort((a, b) => b.counts.SUBMITTED - a.counts.SUBMITTED || a.exam.name.localeCompare(b.exam.name));
    return { entry, review };
  }

  async get(user: AuthUser, id: string): Promise<MarkSheetView> {
    const s = await this.load(user, id);
    const people = this.people(s);
    const isTeacherHere = s.class.subjects.some((x) => x.teacherId === user.id);
    if (!isAdmin(user) && !canEnter(user, people) && !canReview(user, people) && !isTeacherHere) throw new ForbiddenException("You don't teach in this section");
    const students = await this.prisma.student.findMany({
      where: { schoolId: user.schoolId, classId: s.classId, status: 'ACTIVE' },
      select: { id: true, rollNo: true, name: true, admissionNo: true },
      orderBy: [{ rollNo: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
    });
    const marks = new Map((await this.prisma.mark.findMany({ where: { schoolId: user.schoolId, sheetId: id } })).map((m) => [m.studentId, m]));
    return {
      id: s.id,
      status: s.status,
      note: s.note,
      exam: { id: s.exam.id, name: s.exam.name, kind: s.exam.kind, status: s.exam.status, passPercent: s.exam.passPercent },
      class: { id: s.class.id, name: sectionName(s.class) },
      subject: s.paper.subject,
      paper: { theoryMax: Number(s.paper.theoryMax), practicalMax: num(s.paper.practicalMax), date: s.paper.date ? fromDateOnly(s.paper.date) : null },
      teacher: s.class.subjects.find((x) => x.subjectId === s.paper.subjectId)?.teacher ?? null,
      classTeacher: s.class.classTeacher,
      submittedBy: s.submittedBy,
      submittedAt: s.submittedAt?.toISOString() ?? null,
      reviewedBy: s.reviewedBy,
      reviewedAt: s.reviewedAt?.toISOString() ?? null,
      canEdit: this.editable(user, s),
      canReview: s.exam.status === ExamStatus.OPEN && canReview(user, people),
      students: students.map((st) => {
        const m = marks.get(st.id);
        return { ...st, theory: m ? num(m.theory) : null, practical: m ? num(m.practical) : null, isAbsent: m?.isAbsent ?? false };
      }),
    };
  }

  /** Saves changed rows. A row with nothing in it clears that student's marks. */
  async saveMarks(user: AuthUser, id: string, dto: SaveMarksDto) {
    const s = await this.load(user, id);
    if (!this.editable(user, s)) throw new ForbiddenException(this.lockedReason(user, s));
    const ids = dto.marks.map((m) => m.studentId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A student is listed twice');
    const valid = await this.prisma.student.count({ where: { schoolId: user.schoolId, classId: s.classId, status: 'ACTIVE', id: { in: ids } } });
    if (valid !== ids.length) throw new BadRequestException('Some students are not in this section');

    const theoryMax = Number(s.paper.theoryMax);
    const practicalMax = num(s.paper.practicalMax);
    const rows = dto.marks.map((m) => ({
      studentId: m.studentId,
      isAbsent: !!m.isAbsent,
      theory: m.isAbsent ? null : (m.theory ?? null),
      practical: m.isAbsent ? null : (m.practical ?? null),
    }));
    for (const r of rows) {
      const err = markError(r.theory, theoryMax, 'Theory') ?? markError(r.practical, practicalMax, 'Practical');
      if (err) throw new BadRequestException(err);
    }
    const keep = rows.filter((r) => r.isAbsent || r.theory !== null || r.practical !== null);
    await this.prisma.$transaction([
      this.prisma.mark.deleteMany({ where: { schoolId: user.schoolId, sheetId: id, studentId: { in: ids } } }),
      this.prisma.mark.createMany({ data: keep.map((r) => ({ ...r, schoolId: user.schoolId, sheetId: id })) }),
      this.prisma.markSheet.update({ where: { id }, data: { updatedAt: new Date() } }),
    ]);
    return { saved: rows.length };
  }

  /** DRAFT/SENT_BACK → SUBMITTED, once every student has a mark or is absent. */
  async submit(user: AuthUser, id: string) {
    const s = await this.load(user, id);
    if (!canEnter(user, this.people(s))) throw new ForbiddenException("You don't enter marks for this subject");
    if (s.exam.status !== ExamStatus.OPEN) throw new ConflictException('This exam is not open for marks');
    if (s.status === MarkSheetStatus.SUBMITTED || s.status === MarkSheetStatus.APPROVED) throw new ConflictException('Already submitted');
    const [students, marks] = await Promise.all([
      this.prisma.student.findMany({ where: { schoolId: user.schoolId, classId: s.classId, status: 'ACTIVE' }, select: { id: true, name: true, rollNo: true } }),
      this.prisma.mark.findMany({ where: { schoolId: user.schoolId, sheetId: id } }),
    ]);
    const paper = { theoryMax: Number(s.paper.theoryMax), practicalMax: num(s.paper.practicalMax) };
    const byStudent = new Map(marks.map((m) => [m.studentId, { theory: num(m.theory), practical: num(m.practical), isAbsent: m.isAbsent }]));
    const missing = students.filter((st) => !isMarkComplete(paper, byStudent.get(st.id)));
    if (missing.length) {
      const names = missing.slice(0, 3).map((m) => (m.rollNo ? `Roll ${m.rollNo}` : m.name)).join(', ');
      throw new ConflictException(`${missing.length} student${missing.length === 1 ? ' has' : 's have'} no marks yet (${names}${missing.length > 3 ? ', …' : ''}). Enter marks or mark them AB.`);
    }
    await this.transition(id, [MarkSheetStatus.DRAFT, MarkSheetStatus.SENT_BACK], { status: MarkSheetStatus.SUBMITTED, submittedById: user.id, submittedAt: new Date() });
    return this.get(user, id);
  }

  async approve(user: AuthUser, id: string) {
    const s = await this.loadForReview(user, id);
    if (s.status !== MarkSheetStatus.SUBMITTED) throw new ConflictException('Only submitted marks can be approved');
    await this.transition(id, [MarkSheetStatus.SUBMITTED], { status: MarkSheetStatus.APPROVED, reviewedById: user.id, reviewedAt: new Date(), note: null });
    return this.get(user, id);
  }

  /** Back to the subject teacher with a note. An admin can also reopen an approved sheet this way. */
  async sendBack(user: AuthUser, id: string, note: string) {
    const s = await this.loadForReview(user, id);
    const from: MarkSheetStatus[] = isAdmin(user) ? [MarkSheetStatus.SUBMITTED, MarkSheetStatus.APPROVED] : [MarkSheetStatus.SUBMITTED];
    if (!from.includes(s.status))
      throw new ConflictException(s.status === MarkSheetStatus.APPROVED ? 'Already approved. Ask a school admin to reopen it.' : 'Only submitted marks can be sent back');
    await this.transition(id, from, { status: MarkSheetStatus.SENT_BACK, note, reviewedById: user.id, reviewedAt: new Date() });
    return this.get(user, id);
  }

  // ───────────── Helpers ─────────────

  async load(user: AuthUser, id: string) {
    const s = await this.prisma.markSheet.findFirst({ where: { id, schoolId: user.schoolId }, include: SHEET_INCLUDE });
    if (!s || (s.exam.status === ExamStatus.DRAFT && !isAdmin(user))) throw new NotFoundException('Mark sheet not found');
    return s;
  }

  private async loadForReview(user: AuthUser, id: string) {
    const s = await this.load(user, id);
    if (!canReview(user, this.people(s))) throw new ForbiddenException('Only the class teacher or a school admin can review marks');
    if (s.exam.status !== ExamStatus.OPEN) throw new ConflictException(s.exam.status === ExamStatus.PUBLISHED ? 'Results are published. Unpublish them first.' : 'This exam is not open for marks');
    return s;
  }

  people(s: { paper: { subjectId: string }; class: { classTeacherId: string | null; subjects: { subjectId: string; teacherId: string | null }[] } }) {
    return {
      teacherId: s.class.subjects.find((x) => x.subjectId === s.paper.subjectId)?.teacherId ?? null,
      classTeacherId: s.class.classTeacherId,
    };
  }

  /** Subject teachers edit while DRAFT or SENT_BACK; admins edit any time the exam is open. */
  editable(user: AuthUser, s: { status: MarkSheetStatus; exam: { status: ExamStatus } } & Parameters<MarkSheetsService['people']>[0]): boolean {
    if (s.exam.status !== ExamStatus.OPEN) return false;
    if (isAdmin(user)) return true;
    return canEnter(user, this.people(s)) && (s.status === MarkSheetStatus.DRAFT || s.status === MarkSheetStatus.SENT_BACK);
  }

  private lockedReason(user: AuthUser, s: { status: MarkSheetStatus; exam: { status: ExamStatus } } & Parameters<MarkSheetsService['people']>[0]): string {
    if (s.exam.status === ExamStatus.PUBLISHED) return 'Results are published';
    if (s.exam.status !== ExamStatus.OPEN) return 'This exam is not open for marks';
    if (!canEnter(user, this.people(s))) return "You don't enter marks for this subject";
    return s.status === MarkSheetStatus.APPROVED ? 'These marks are approved. Ask a school admin to reopen them.' : 'These marks are submitted. Ask the class teacher to send them back to change them.';
  }

  /** Moves a sheet's status only if nobody moved it first. */
  private async transition(id: string, from: MarkSheetStatus[], data: Record<string, unknown>) {
    const { count } = await this.prisma.markSheet.updateMany({ where: { id, status: { in: from } }, data });
    if (!count) throw new ConflictException('Someone else just changed this sheet. Refresh and try again.');
  }

  private async studentCounts(schoolId: string, classIds: string[]) {
    if (!classIds.length) return new Map<string, number>();
    const rows = await this.prisma.student.groupBy({ by: ['classId'], where: { schoolId, classId: { in: classIds }, status: 'ACTIVE' }, _count: true });
    return new Map(rows.map((r) => [r.classId!, r._count]));
  }
}
