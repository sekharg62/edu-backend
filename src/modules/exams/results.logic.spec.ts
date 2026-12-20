import { describe, expect, it } from 'vitest';
import { DEFAULT_BANDS, attendancePercent, gradeFor, markError, ranks, studentScore, subjectScore } from './results.logic.js';

const theoryOnly = { theoryMax: 100, practicalMax: null };
const withPractical = { theoryMax: 80, practicalMax: 20 };

describe('gradeFor', () => {
  it('uses the default A+ … F bands', () => {
    expect(gradeFor(100, DEFAULT_BANDS)).toBe('A+');
    expect(gradeFor(90, DEFAULT_BANDS)).toBe('A+');
    expect(gradeFor(89.99, DEFAULT_BANDS)).toBe('A');
    expect(gradeFor(70, DEFAULT_BANDS)).toBe('B+');
    expect(gradeFor(33, DEFAULT_BANDS)).toBe('D');
    expect(gradeFor(32.9, DEFAULT_BANDS)).toBe('F');
    expect(gradeFor(0, DEFAULT_BANDS)).toBe('F');
  });
});

describe('subjectScore', () => {
  it('adds theory and practical', () => {
    const s = subjectScore(withPractical, { theory: 70.5, practical: 18, isAbsent: false }, DEFAULT_BANDS);
    expect(s).toMatchObject({ total: 88.5, max: 100, percent: 88.5, grade: 'A', complete: true });
  });
  it('is incomplete without the practical part', () => {
    const s = subjectScore(withPractical, { theory: 70, practical: null, isAbsent: false }, DEFAULT_BANDS);
    expect(s.complete).toBe(false);
    expect(s.grade).toBeNull();
  });
  it('counts absent as 0 but complete', () => {
    const s = subjectScore(theoryOnly, { theory: null, practical: null, isAbsent: true }, DEFAULT_BANDS);
    expect(s).toMatchObject({ total: 0, percent: 0, grade: 'F', isAbsent: true, complete: true });
  });
  it('has no score when nothing is entered', () => {
    expect(subjectScore(theoryOnly, undefined, DEFAULT_BANDS)).toMatchObject({ total: null, complete: false });
  });
});

describe('studentScore', () => {
  const papers = [theoryOnly, withPractical];
  it('totals, grades and passes', () => {
    const r = studentScore(
      papers,
      [
        { theory: 60, practical: null, isAbsent: false },
        { theory: 50, practical: 15, isAbsent: false },
      ],
      33,
      DEFAULT_BANDS,
    );
    expect(r).toMatchObject({ total: 125, max: 200, percent: 62.5, grade: 'B', result: 'PASS', complete: true });
  });
  it('fails when one subject is below the pass mark, even with a good total', () => {
    const r = studentScore(
      papers,
      [
        { theory: 99, practical: null, isAbsent: false },
        { theory: 20, practical: 5, isAbsent: false },
      ],
      33,
      DEFAULT_BANDS,
    );
    expect(r.percent).toBe(62);
    expect(r.result).toBe('FAIL');
  });
  it('fails when absent in a subject', () => {
    const r = studentScore(
      papers,
      [
        { theory: 90, practical: null, isAbsent: false },
        { theory: null, practical: null, isAbsent: true },
      ],
      33,
      DEFAULT_BANDS,
    );
    expect(r.result).toBe('FAIL');
  });
  it('has no result until complete', () => {
    const r = studentScore(papers, [{ theory: 90, practical: null, isAbsent: false }, undefined], 33, DEFAULT_BANDS);
    expect(r).toMatchObject({ result: null, percent: null, grade: null, complete: false, total: 90 });
  });
});

describe('ranks', () => {
  it('shares ranks on ties and skips incomplete', () => {
    const r = ranks([
      { id: 'a', total: 90, complete: true },
      { id: 'b', total: 95, complete: true },
      { id: 'c', total: 90, complete: true },
      { id: 'd', total: 80, complete: true },
      { id: 'e', total: 99, complete: false },
    ]);
    expect(Object.fromEntries(r)).toEqual({ b: 1, a: 2, c: 2, d: 4 });
  });
});

describe('attendancePercent', () => {
  it('counts late as present and half day as half', () => {
    expect(attendancePercent({ PRESENT: 7, ABSENT: 1, LATE: 1, HALF_DAY: 1 })).toBe(85);
    expect(attendancePercent({ PRESENT: 0, ABSENT: 0, LATE: 0, HALF_DAY: 0 })).toBeNull();
  });
});

describe('markError', () => {
  it('checks range and half marks', () => {
    expect(markError(null, 80, 'Theory')).toBeNull();
    expect(markError(80, 80, 'Theory')).toBeNull();
    expect(markError(42.5, 80, 'Theory')).toBeNull();
    expect(markError(81, 80, 'Theory')).toMatch(/maximum/);
    expect(markError(-1, 80, 'Theory')).toMatch(/0 or more/);
    expect(markError(42.3, 80, 'Theory')).toMatch(/half/);
    expect(markError(5, null, 'Practical')).toMatch(/no practical/);
  });
});
