import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { canEnter, canManageExam, canReview } from './exam-access.js';
import type { ExamsService } from './exams.service.js';
import { MarkSheetsService } from './mark-sheets.service.js';

const admin: AuthUser = { id: 'a1', schoolId: 's1', name: 'Admin', mobile: '9000000001', email: null, roles: ['SCHOOL_ADMIN'] };
const subjectTeacher: AuthUser = { ...admin, id: 'sub', name: 'Maths teacher', roles: ['TEACHER'] };
const classTeacher: AuthUser = { ...admin, id: 'ct', name: 'Class teacher', roles: ['TEACHER'] };
const other: AuthUser = { ...admin, id: 'x', name: 'Other', roles: ['TEACHER'] };

function sheet(status: string, examStatus = 'OPEN', teacherId: string | null = 'sub') {
  return {
    id: 'sh1',
    classId: 'c1',
    status,
    note: null,
    submittedBy: null,
    submittedAt: null,
    reviewedBy: null,
    reviewedAt: null,
    exam: { id: 'e1', name: 'Half-yearly', kind: 'SCHOOL_EXAM', status: examStatus, passPercent: 33, startDate: null },
    paper: { theoryMax: 80, practicalMax: 20, date: null, subjectId: 'm', subject: { id: 'm', name: 'Maths' } },
    class: { id: 'c1', section: 'A', grade: { name: '5' }, classTeacherId: 'ct', classTeacher: { id: 'ct', name: 'Class teacher' }, subjects: [{ subjectId: 'm', teacherId, teacher: teacherId ? { id: teacherId, name: 'T' } : null }] },
  };
}

function setup(s: ReturnType<typeof sheet>, marks: { studentId: string; theory: number | null; practical: number | null; isAbsent: boolean }[] = []) {
  const prisma = {
    markSheet: { findFirst: vi.fn().mockResolvedValue(s), updateMany: vi.fn().mockResolvedValue({ count: 1 }), update: vi.fn() },
    student: {
      count: vi.fn().mockResolvedValue(1),
      findMany: vi.fn().mockResolvedValue([
        { id: 'st1', rollNo: 1, name: 'Aarav', admissionNo: 'A1' },
        { id: 'st2', rollNo: 2, name: 'Bina', admissionNo: 'A2' },
      ]),
    },
    mark: { findMany: vi.fn().mockResolvedValue(marks), deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const service = new MarkSheetsService(prisma as unknown as PrismaService, {} as ExamsService);
  return { prisma, service };
}

describe('exam access rules', () => {
  it('lets the subject teacher enter, the class teacher only when no subject teacher', () => {
    expect(canEnter(subjectTeacher, { teacherId: 'sub', classTeacherId: 'ct' })).toBe(true);
    expect(canEnter(classTeacher, { teacherId: 'sub', classTeacherId: 'ct' })).toBe(false);
    expect(canEnter(classTeacher, { teacherId: null, classTeacherId: 'ct' })).toBe(true);
    expect(canEnter(admin, { teacherId: 'sub', classTeacherId: 'ct' })).toBe(true);
    expect(canEnter(other, { teacherId: 'sub', classTeacherId: 'ct' })).toBe(false);
  });
  it('lets only the class teacher or an admin review', () => {
    expect(canReview(classTeacher, { classTeacherId: 'ct' })).toBe(true);
    expect(canReview(subjectTeacher, { classTeacherId: 'ct' })).toBe(false);
    expect(canReview(admin, { classTeacherId: 'ct' })).toBe(true);
  });
  it('lets a teacher manage only the class tests they set', () => {
    expect(canManageExam(subjectTeacher, { kind: 'CLASS_TEST', createdById: 'sub' })).toBe(true);
    expect(canManageExam(other, { kind: 'CLASS_TEST', createdById: 'sub' })).toBe(false);
    expect(canManageExam(subjectTeacher, { kind: 'SCHOOL_EXAM', createdById: 'sub' })).toBe(false);
  });
});

describe('MarkSheetsService', () => {
  it('saves marks for the subject teacher and clears empty rows', async () => {
    const { prisma, service } = setup(sheet('DRAFT'));
    prisma.student.count.mockResolvedValue(2);
    await service.saveMarks(subjectTeacher, 'sh1', {
      marks: [
        { studentId: 'st1', theory: 70.5, practical: 18 },
        { studentId: 'st2', theory: null, practical: null },
      ],
    });
    expect(prisma.mark.createMany).toHaveBeenCalledWith({
      data: [{ studentId: 'st1', isAbsent: false, theory: 70.5, practical: 18, schoolId: 's1', sheetId: 'sh1' }],
    });
  });

  it('rejects marks above the maximum', async () => {
    const { service } = setup(sheet('DRAFT'));
    await expect(service.saveMarks(subjectTeacher, 'sh1', { marks: [{ studentId: 'st1', theory: 81 }] })).rejects.toThrow(BadRequestException);
  });

  it("doesn't let the class teacher edit another teacher's subject", async () => {
    const { service } = setup(sheet('DRAFT'));
    await expect(service.saveMarks(classTeacher, 'sh1', { marks: [{ studentId: 'st1', theory: 50, practical: 10 }] })).rejects.toThrow(ForbiddenException);
  });

  it('locks a submitted sheet for the subject teacher but not for an admin', async () => {
    const { service } = setup(sheet('SUBMITTED'));
    await expect(service.saveMarks(subjectTeacher, 'sh1', { marks: [{ studentId: 'st1', theory: 50, practical: 10 }] })).rejects.toThrow(/send them back/);
    await expect(service.saveMarks(admin, 'sh1', { marks: [{ studentId: 'st1', theory: 50, practical: 10 }] })).resolves.toEqual({ saved: 1 });
  });

  it("won't submit until every student has marks or AB", async () => {
    const { service } = setup(sheet('DRAFT'), [{ studentId: 'st1', theory: 50, practical: null, isAbsent: false }]);
    await expect(service.submit(subjectTeacher, 'sh1')).rejects.toThrow(/2 students have no marks yet \(Roll 1, Roll 2\)/);
  });

  it('submits a complete sheet', async () => {
    const { prisma, service } = setup(sheet('SENT_BACK'), [
      { studentId: 'st1', theory: 50, practical: 10, isAbsent: false },
      { studentId: 'st2', theory: null, practical: null, isAbsent: true },
    ]);
    await service.submit(subjectTeacher, 'sh1');
    expect(prisma.markSheet.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'sh1', status: { in: ['DRAFT', 'SENT_BACK'] } }, data: expect.objectContaining({ status: 'SUBMITTED' }) }),
    );
  });

  it('lets only the class teacher approve', async () => {
    const { prisma, service } = setup(sheet('SUBMITTED'));
    await expect(service.approve(subjectTeacher, 'sh1')).rejects.toThrow(ForbiddenException);
    await service.approve(classTeacher, 'sh1');
    expect(prisma.markSheet.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'APPROVED', reviewedById: 'ct' }) }));
  });

  it('sends back with a note; only an admin can reopen an approved sheet', async () => {
    const { service } = setup(sheet('APPROVED'));
    await expect(service.sendBack(classTeacher, 'sh1', 'Check roll 4')).rejects.toThrow(/school admin to reopen/);
    await expect(service.sendBack(admin, 'sh1', 'Check roll 4')).resolves.toBeDefined();
  });

  it('refuses review changes after results are published', async () => {
    const { service } = setup(sheet('SUBMITTED', 'PUBLISHED'));
    await expect(service.approve(classTeacher, 'sh1')).rejects.toThrow(ConflictException);
  });

  it('reports a race when someone else moved the sheet first', async () => {
    const { prisma, service } = setup(sheet('SUBMITTED'));
    prisma.markSheet.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.approve(classTeacher, 'sh1')).rejects.toThrow(/Someone else/);
  });
});
