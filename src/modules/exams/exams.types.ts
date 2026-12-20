import type { ExamKind, ExamStatus, MarkSheetStatus } from '../../generated/prisma/enums.js';
import type { ResultStatus } from './results.logic.js';

export type Person = { id: string; name: string };

export type SheetCounts = Record<MarkSheetStatus, number> & { total: number };

export interface ExamSummary {
  id: string;
  academicYearId: string;
  name: string;
  kind: ExamKind;
  status: ExamStatus;
  countsInResult: boolean;
  passPercent: number;
  startDate: string | null;
  endDate: string | null;
  publishedAt: string | null;
  createdBy: Person | null;
  /** Can edit, delete and publish it. */
  canManage: boolean;
  /** Class tests: the subject. */
  subjects: string[];
  progress: SheetCounts;
}

export interface ExamPaperView {
  id: string;
  grade: { id: string; name: string };
  subject: { id: string; name: string };
  theoryMax: number;
  practicalMax: number | null;
  date: string | null;
  /** How many sections got a sheet. */
  sections: number;
  hasMarks: boolean;
}

export interface ExamDetail extends ExamSummary {
  papers: ExamPaperView[];
}

export interface ExamProgress {
  subjects: { id: string; name: string }[];
  sections: {
    classId: string;
    name: string;
    classTeacher: Person | null;
    students: number;
    sheets: { id: string; subjectId: string; status: MarkSheetStatus; note: string | null; teacher: Person | null; entered: number }[];
  }[];
}

export interface SheetListItem {
  id: string;
  status: MarkSheetStatus;
  note: string | null;
  exam: { id: string; name: string; kind: ExamKind; status: ExamStatus; startDate: string | null };
  class: { id: string; name: string };
  subject: { id: string; name: string };
  paperDate: string | null;
  entered: number;
  students: number;
  updatedAt: string;
}

export interface ReviewListItem {
  exam: { id: string; name: string; kind: ExamKind; status: ExamStatus };
  class: { id: string; name: string };
  counts: SheetCounts;
}

export interface MarkSheetView {
  id: string;
  status: MarkSheetStatus;
  note: string | null;
  exam: { id: string; name: string; kind: ExamKind; status: ExamStatus; passPercent: number };
  class: { id: string; name: string };
  subject: { id: string; name: string };
  paper: { theoryMax: number; practicalMax: number | null; date: string | null };
  teacher: Person | null;
  classTeacher: Person | null;
  submittedBy: Person | null;
  submittedAt: string | null;
  reviewedBy: Person | null;
  reviewedAt: string | null;
  canEdit: boolean;
  canReview: boolean;
  students: { id: string; rollNo: number | null; name: string; admissionNo: string; theory: number | null; practical: number | null; isAbsent: boolean }[];
}

export interface UploadPreview {
  rows: {
    row: number;
    admissionNo: string | null;
    rollNo: number | null;
    name: string | null;
    studentId: string | null;
    theory: number | null;
    practical: number | null;
    isAbsent: boolean;
    /** True when the row has no marks and would clear the student. */
    blank: boolean;
    errors: string[];
  }[];
  /** Students of the section the file doesn't mention. */
  missing: { id: string; rollNo: number | null; name: string }[];
  fileErrors: string[];
}

export interface SectionResult {
  exam: { id: string; name: string; kind: ExamKind; status: ExamStatus; passPercent: number; countsInResult: boolean };
  class: { id: string; name: string; gradeId: string; classTeacher: Person | null };
  canReview: boolean;
  bands: { label: string; minPercent: number }[];
  subjects: { sheetId: string; subjectId: string; name: string; theoryMax: number; practicalMax: number | null; max: number; status: MarkSheetStatus; note: string | null; teacher: Person | null }[];
  students: {
    id: string;
    rollNo: number | null;
    name: string;
    admissionNo: string;
    marks: ({ theory: number | null; practical: number | null; isAbsent: boolean; total: number | null; grade: string | null } | null)[];
    total: number;
    max: number;
    percent: number | null;
    grade: string | null;
    result: ResultStatus | null;
    rank: number | null;
    remark: string | null;
  }[];
  summary: { students: number; complete: number; passed: number; failed: number; average: number | null; highest: number | null };
}

export interface StudentExamResult {
  exam: { id: string; name: string; kind: ExamKind; countsInResult: boolean; startDate: string | null; publishedAt: string | null };
  class: { id: string; name: string };
  subjects: { name: string; total: number | null; max: number; grade: string | null; isAbsent: boolean }[];
  total: number;
  max: number;
  percent: number | null;
  grade: string | null;
  result: ResultStatus | null;
  rank: number | null;
  outOf: number;
  remark: string | null;
}

export interface TestOption {
  subject: { id: string; name: string };
  class: { id: string; name: string; gradeId: string };
}
