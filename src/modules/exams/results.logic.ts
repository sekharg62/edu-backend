/**
 * Pure result maths: subject totals, grades, pass/fail and rank. No database here,
 * so the rules are easy to test and are the same for the screen and the export.
 */

export interface Band {
  label: string;
  minPercent: number;
}

/** Default scale (A+ … F, F below the 33% pass mark), used until a school saves its own. */
export const DEFAULT_BANDS: readonly Band[] = [
  { label: 'A+', minPercent: 90 },
  { label: 'A', minPercent: 80 },
  { label: 'B+', minPercent: 70 },
  { label: 'B', minPercent: 60 },
  { label: 'C+', minPercent: 50 },
  { label: 'C', minPercent: 40 },
  { label: 'D', minPercent: 33 },
  { label: 'F', minPercent: 0 },
];

export interface PaperLite {
  theoryMax: number;
  practicalMax: number | null;
}

export interface MarkLite {
  theory: number | null;
  practical: number | null;
  isAbsent: boolean;
}

export interface SubjectScore {
  /** Marks scored; 0 when absent; null until entered. */
  total: number | null;
  max: number;
  percent: number | null;
  grade: string | null;
  isAbsent: boolean;
  /** Every part of the paper has a mark, or the student was absent. */
  complete: boolean;
}

export type ResultStatus = 'PASS' | 'FAIL';

export interface StudentScore {
  subjects: SubjectScore[];
  total: number;
  max: number;
  percent: number | null;
  grade: string | null;
  /** null until every subject is complete. */
  result: ResultStatus | null;
  complete: boolean;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;
export const round2 = (n: number) => Math.round(n * 100) / 100;

export function paperMax(p: PaperLite): number {
  return p.theoryMax + (p.practicalMax ?? 0);
}

/** Highest band whose minimum the percentage reaches. */
export function gradeFor(percent: number, bands: readonly Band[]): string {
  const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
  return (sorted.find((b) => percent >= b.minPercent) ?? sorted[sorted.length - 1]).label;
}

export function isMarkComplete(p: PaperLite, m: MarkLite | undefined): boolean {
  if (!m) return false;
  if (m.isAbsent) return true;
  return m.theory !== null && (p.practicalMax === null || m.practical !== null);
}

export function subjectScore(p: PaperLite, m: MarkLite | undefined, bands: readonly Band[]): SubjectScore {
  const max = paperMax(p);
  const complete = isMarkComplete(p, m);
  if (!m || (!m.isAbsent && m.theory === null && m.practical === null)) {
    return { total: null, max, percent: null, grade: null, isAbsent: false, complete: false };
  }
  const total = m.isAbsent ? 0 : round1((m.theory ?? 0) + (m.practical ?? 0));
  const percent = round2((total / max) * 100);
  return { total, max, percent, grade: complete ? gradeFor(percent, bands) : null, isAbsent: m.isAbsent, complete };
}

/**
 * A student's result over the papers of one exam. Pass = at least `passPercent` in every
 * subject (absent counts as 0) and overall.
 */
export function studentScore(
  papers: readonly PaperLite[],
  marks: readonly (MarkLite | undefined)[],
  passPercent: number,
  bands: readonly Band[],
): StudentScore {
  const subjects = papers.map((p, i) => subjectScore(p, marks[i], bands));
  const complete = subjects.length > 0 && subjects.every((s) => s.complete);
  const total = round1(subjects.reduce((sum, s) => sum + (s.total ?? 0), 0));
  const max = round1(subjects.reduce((sum, s) => sum + s.max, 0));
  const percent = complete && max > 0 ? round2((total / max) * 100) : null;
  const passed = percent !== null && percent >= passPercent && subjects.every((s) => (s.percent ?? 0) >= passPercent);
  return {
    subjects,
    total,
    max,
    percent,
    grade: percent === null ? null : gradeFor(percent, bands),
    result: complete ? (passed ? 'PASS' : 'FAIL') : null,
    complete,
  };
}

/** Rank by total, highest first; equal totals share a rank (1, 1, 3). Incomplete results get no rank. */
export function ranks(rows: readonly { id: string; total: number; complete: boolean }[]): Map<string, number> {
  const ranked = rows.filter((r) => r.complete).sort((a, b) => b.total - a.total);
  const out = new Map<string, number>();
  ranked.forEach((r, i) => {
    const prev = ranked[i - 1];
    out.set(r.id, prev && prev.total === r.total ? out.get(prev.id)! : i + 1);
  });
  return out;
}

/** Attendance % as the attendance module counts it: late = present, half day = ½, leave left out. */
export function attendancePercent(c: { PRESENT: number; ABSENT: number; LATE: number; HALF_DAY: number }): number | null {
  const days = c.PRESENT + c.ABSENT + c.LATE + c.HALF_DAY;
  if (!days) return null;
  return round1(((c.PRESENT + c.LATE + c.HALF_DAY / 2) / days) * 100);
}

/** Checks one typed or uploaded mark against its maximum. Returns an error message or null. */
export function markError(value: number | null, max: number | null, part: string): string | null {
  if (value === null) return null;
  if (max === null) return `${part}: this paper has no ${part.toLowerCase()} marks`;
  if (!Number.isFinite(value) || value < 0) return `${part}: enter 0 or more`;
  if (value > max) return `${part}: more than the maximum (${max})`;
  if (Math.round(value * 2) !== value * 2) return `${part}: use whole or half marks (e.g. 42.5)`;
  return null;
}
