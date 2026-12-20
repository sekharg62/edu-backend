import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { todayInSchool } from '../../common/dates.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { DayInfo } from '../calendar/calendar.logic.js';
import type { CalendarService } from '../calendar/calendar.service.js';
import {
  AttendanceService,
  canEditDate,
  monthRange,
  NOT_CLASS_TEACHER,
  TEACHER_EDIT_WINDOW,
} from './attendance.service.js';

const admin: AuthUser = {
  id: 'a1',
  schoolId: 's1',
  name: 'Admin',
  mobile: '9000000001',
  email: null,
  roles: ['SCHOOL_ADMIN'],
};
const teacher: AuthUser = {
  ...admin,
  id: 't1',
  name: 'Priya',
  roles: ['TEACHER'],
};
const TODAY = '2026-12-20';
const year = {
  startDate: new Date('2026-04-01'),
  endDate: new Date('2027-03-31'),
};

describe('canEditDate', () => {
  it('lets teachers edit today and yesterday only', () => {
    expect(canEditDate(teacher, TODAY, TODAY)).toBe(true);
    expect(canEditDate(teacher, '2026-12-19', TODAY)).toBe(true);
    expect(canEditDate(teacher, '2026-12-18', TODAY)).toBe(false);
  });
  it('lets admins edit any past day, never the future', () => {
    expect(canEditDate(admin, '2026-06-01', TODAY)).toBe(true);
    expect(canEditDate(admin, '2026-12-21', TODAY)).toBe(false);
  });
});

describe('monthRange', () => {
  it('handles month lengths and leap years', () => {
    expect(monthRange('2026-12')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      days: 31,
    });
    expect(monthRange('2028-02')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
      days: 29,
    });
  });
});

const working = (date: string): DayInfo => ({
  date,
  status: 'WORKING',
  timetableDay: 'MON',
  title: null,
  eventIds: [],
});

function setup(
  classTeacherId = 't1',
  students = [{ id: 'st1' }, { id: 'st2' }],
) {
  const tx = {
    attendance: { deleteMany: vi.fn(), createMany: vi.fn() },
    attendanceSession: {
      upsert: vi
        .fn()
        .mockResolvedValue({
          createdAt: new Date(),
          updatedAt: new Date(),
          markedBy: { name: 'Priya' },
          updatedBy: null,
        }),
    },
  };
  const attendanceFindMany = vi.fn().mockResolvedValue([]);
  const sessionFindMany = vi.fn().mockResolvedValue([]);
  const prisma = {
    class: {
      findFirst: vi
        .fn()
        .mockResolvedValue({ classTeacherId, academicYear: year }),
    },
    student: { findMany: vi.fn().mockResolvedValue(students) },
    attendance: { findMany: attendanceFindMany },
    attendanceSession: { findMany: sessionFindMany },
    $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  } as unknown as PrismaService;
  const calendar = {
    dayFor: vi.fn((_s: string, date: string) => Promise.resolve(working(date))),
    specialDays: vi.fn().mockResolvedValue([]),
  };
  const service = new AttendanceService(
    prisma,
    calendar as unknown as CalendarService,
  );
  return { service, tx, attendanceFindMany, sessionFindMany, calendar };
}

const today = todayInSchool();
const body = (
  entries: { studentId: string; status: 'PRESENT' | 'ABSENT' }[],
  date = today,
) => ({ classId: 'c1', date, entries });

describe('AttendanceService.save', () => {
  it('replaces the marks and records the session in one transaction', async () => {
    const { service, tx } = setup();
    await service.save(
      teacher,
      body([
        { studentId: 'st1', status: 'PRESENT' },
        { studentId: 'st2', status: 'ABSENT' },
      ]),
    );
    expect(tx.attendance.deleteMany).toHaveBeenCalledWith({
      where: {
        schoolId: 's1',
        date: expect.any(Date),
        studentId: { in: ['st1', 'st2'] },
      },
    });
    expect(tx.attendance.createMany.mock.calls[0][0].data).toHaveLength(2);
    expect(tx.attendanceSession.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ markedById: 't1' }),
        update: { updatedById: 't1' },
      }),
    );
  });

  it('blocks a teacher who isn’t the class teacher', async () => {
    const { service } = setup('someone-else');
    await expect(
      service.save(teacher, body([{ studentId: 'st1', status: 'PRESENT' }])),
    ).rejects.toThrow(new ForbiddenException(NOT_CLASS_TEACHER));
  });

  it('requires every student exactly once', async () => {
    const { service } = setup();
    await expect(
      service.save(admin, body([{ studentId: 'st1', status: 'PRESENT' }])),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.save(
        admin,
        body([
          { studentId: 'st1', status: 'PRESENT' },
          { studentId: 'st1', status: 'ABSENT' },
        ]),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.save(
        admin,
        body([
          { studentId: 'st1', status: 'PRESENT' },
          { studentId: 'x', status: 'ABSENT' },
        ]),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stops teachers editing older days', async () => {
    const { service } = setup();
    const old = new Date(Date.now() - 5 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await expect(
      service.save(
        teacher,
        body([{ studentId: 'st1', status: 'PRESENT' }], old),
      ),
    ).rejects.toThrow(new ForbiddenException(TEACHER_EDIT_WINDOW));
  });

  it('refuses holidays and weekly offs, but allows event days', async () => {
    const { service, calendar, tx } = setup();
    const entries = [
      { studentId: 'st1', status: 'PRESENT' as const },
      { studentId: 'st2', status: 'PRESENT' as const },
    ];
    calendar.dayFor.mockResolvedValueOnce({
      ...working(today),
      status: 'HOLIDAY',
      timetableDay: null,
      title: 'Diwali',
    });
    await expect(service.save(admin, body(entries))).rejects.toThrow(
      new ConflictException(
        'Diwali is a holiday: attendance isn’t taken on holidays',
      ),
    );
    calendar.dayFor.mockResolvedValueOnce({
      ...working(today),
      status: 'WEEKLY_OFF',
      timetableDay: null,
      title: 'Weekly off',
    });
    await expect(service.save(admin, body(entries))).rejects.toBeInstanceOf(
      ConflictException,
    );
    calendar.dayFor.mockResolvedValueOnce({
      ...working(today),
      status: 'EVENT_DAY',
      timetableDay: null,
      title: 'Independence Day',
    });
    await service.save(admin, body(entries));
    expect(tx.attendanceSession.upsert).toHaveBeenCalledTimes(1);
  });

  it('rejects future dates', async () => {
    const { service } = setup();
    await expect(
      service.save(
        admin,
        body([{ studentId: 'st1', status: 'PRESENT' }], '2099-01-01'),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AttendanceService.classMonth', () => {
  it('returns one mark character per day', async () => {
    const { service, attendanceFindMany, sessionFindMany } = setup('t1', [
      { id: 'st1', name: 'Riya', rollNo: 1 },
    ] as never);
    attendanceFindMany.mockResolvedValue([
      { studentId: 'st1', date: new Date('2026-12-01'), status: 'PRESENT' },
      { studentId: 'st1', date: new Date('2026-12-03'), status: 'ABSENT' },
    ]);
    sessionFindMany.mockResolvedValue([
      { date: new Date('2026-12-03') },
      { date: new Date('2026-12-01') },
    ]);
    const res = await service.classMonth(teacher, 'c1', '2026-12');
    expect(res.markedDays).toEqual([1, 3]);
    expect(res.students[0].marks).toBe('P-A' + '-'.repeat(28));
  });
});
