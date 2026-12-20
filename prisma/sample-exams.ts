/**
 * Demo exams for the seed: a published half-yearly with marks for every student, and an
 * open unit test part-way through marks entry (some subjects submitted, some drafts, some empty),
 * so every screen of Exams & results has something to show.
 */
import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import { toDateOnly } from '../src/common/dates.js';

type Section = { id: string; gradeId: string; classTeacherId: string };
type ClassSubjectRow = { classId: string; subjectId: string; teacherId: string | null };
type StudentRow = { id: string; classId: string };

const SKIP = ['Art & Craft', 'Physical Education', 'Rhymes & Stories'];
const WITH_PRACTICAL = ['Science', 'Computer'];

export async function addSampleExams(
  prisma: PrismaClient,
  input: {
    schoolId: string;
    yearId: string;
    adminId: string;
    sections: Section[];
    classSubjects: ClassSubjectRow[];
    students: StudentRow[];
    subjectName: (id: string) => string;
    rand: () => number;
  },
) {
  const { schoolId, yearId, adminId, sections, classSubjects, students, subjectName, rand } = input;
  const roundHalf = (n: number) => Math.round(n * 2) / 2;
  // Each student has an ability (35–97%) so marks across subjects look consistent.
  const ability = new Map(students.map((s) => [s.id, 35 + rand() * 62]));
  const score = (studentId: string, max: number) => Math.min(max, Math.max(0, roundHalf(((ability.get(studentId)! + (rand() - 0.5) * 24) / 100) * max)));

  const marks: Prisma.MarkCreateManyInput[] = [];
  const sheets: Prisma.MarkSheetCreateManyInput[] = [];
  const papers: Prisma.ExamPaperCreateManyInput[] = [];
  const now = new Date();

  async function exam(name: string, opts: { start: string; end: string; status: 'OPEN' | 'PUBLISHED'; grades: (s: Section) => boolean; max: (subject: string) => { theory: number; practical: number | null }; sheetState: (i: number) => 'EMPTY' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' }) {
    const event = await prisma.calendarEvent.create({
      data: { schoolId, academicYearId: yearId, title: name, type: 'INFO', startDate: toDateOnly(opts.start), endDate: toDateOnly(opts.end), description: 'Exam (added from Exams)' },
    });
    const examId = randomUUID();
    await prisma.exam.create({
      data: {
        id: examId, schoolId, academicYearId: yearId, name, kind: 'SCHOOL_EXAM', status: opts.status, countsInResult: true, passPercent: 33,
        startDate: toDateOnly(opts.start), endDate: toDateOnly(opts.end), calendarEventId: event.id, createdById: adminId,
        publishedAt: opts.status === 'PUBLISHED' ? now : null,
      },
    });
    const paperIds = new Map<string, { id: string; theory: number; practical: number | null }>();
    let i = 0;
    for (const sec of sections.filter(opts.grades)) {
      for (const cs of classSubjects.filter((c) => c.classId === sec.id && !SKIP.includes(subjectName(c.subjectId)))) {
        const key = `${sec.gradeId}:${cs.subjectId}`;
        if (!paperIds.has(key)) {
          const m = opts.max(subjectName(cs.subjectId));
          const id = randomUUID();
          paperIds.set(key, { id, ...m });
          papers.push({ id, schoolId, examId, gradeId: sec.gradeId, subjectId: cs.subjectId, theoryMax: m.theory, practicalMax: m.practical });
        }
        const paper = paperIds.get(key)!;
        const state = opts.sheetState(i++);
        const sheetId = randomUUID();
        const done = state === 'SUBMITTED' || state === 'APPROVED';
        sheets.push({
          id: sheetId, schoolId, examId, paperId: paper.id, classId: sec.id,
          status: state === 'EMPTY' ? 'DRAFT' : state,
          submittedById: done ? cs.teacherId : null, submittedAt: done ? now : null,
          reviewedById: state === 'APPROVED' ? sec.classTeacherId : null, reviewedAt: state === 'APPROVED' ? now : null,
        });
        if (state === 'EMPTY') continue;
        const kids = students.filter((s) => s.classId === sec.id);
        kids.forEach((st, k) => {
          if (state === 'DRAFT' && k >= kids.length / 2) return; // half-filled draft
          const absent = rand() < 0.015;
          marks.push({
            schoolId, sheetId, studentId: st.id, isAbsent: absent,
            theory: absent ? null : score(st.id, paper.theory),
            practical: absent || paper.practical === null ? null : score(st.id, paper.practical),
          });
        });
      }
    }
  }

  await exam('Half-yearly 2026', {
    start: '2026-09-21', end: '2026-09-30', status: 'PUBLISHED',
    grades: (s) => !isPre(s),
    max: (subject) => (WITH_PRACTICAL.includes(subject) ? { theory: 80, practical: 20 } : { theory: 100, practical: null }),
    sheetState: () => 'APPROVED',
  });
  await exam('Unit test 3', {
    start: '2026-12-14', end: '2026-12-18', status: 'OPEN',
    grades: (s) => !isPre(s),
    max: () => ({ theory: 25, practical: null }),
    sheetState: (i) => (['SUBMITTED', 'SUBMITTED', 'DRAFT', 'EMPTY', 'APPROVED'] as const)[i % 5],
  });

  /** Pre-primary sections have no Hindi and no written exams. */
  function isPre(s: Section) {
    return !classSubjects.some((c) => c.classId === s.id && subjectName(c.subjectId) === 'Hindi');
  }

  const batch = async <T>(rows: T[], write: (chunk: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 200) await write(rows.slice(i, i + 200));
  };
  await batch(papers, (data) => prisma.examPaper.createMany({ data }));
  await batch(sheets, (data) => prisma.markSheet.createMany({ data }));
  await batch(marks, (data) => prisma.mark.createMany({ data }));

  // A few class-teacher remarks on the half-yearly
  const half = await prisma.exam.findFirstOrThrow({ where: { schoolId, name: 'Half-yearly 2026' }, select: { id: true } });
  const REMARKS = ['Excellent work, keep it up!', 'Good progress this term.', 'Needs to practise Mathematics regularly.', 'Attentive in class; can do better in written work.', 'Very good. Should read more English books.'];
  const remarked = students.filter(() => rand() < 0.4).map((s) => ({ schoolId, examId: half.id, studentId: s.id, remark: REMARKS[Math.floor(rand() * REMARKS.length)] }));
  const halfSheets = new Set(sheets.filter((s) => s.examId === half.id).map((s) => s.classId));
  await batch(remarked.filter((r) => halfSheets.has(students.find((s) => s.id === r.studentId)!.classId)), (data) => prisma.examRemark.createMany({ data }));

  return { exams: 2, papers: papers.length, sheets: sheets.length, marks: marks.length };
}
