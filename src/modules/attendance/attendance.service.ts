import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  addDays,
  fromDateOnly,
  toDateOnly,
  todayInSchool,
} from '../../common/dates.js';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  AttendanceStatus,
  StudentStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CLOSED, type DayInfo, DayStatus } from '../calendar/calendar.logic.js';
import { CalendarService } from '../calendar/calendar.service.js';
import type {
  CalendarNoteDto,
  ClassMonthDto,
  DaySummaryDto,
  RegisterDto,
  SaveRegisterDto,
  SessionInfoDto,
  StatusCountsDto,
  MonthSpecialDayDto,
  StudentMonthDto,
} from './dto/attendance.dto.js';

export const NOT_CLASS_TEACHER =
  'Only the class teacher or a school admin can take this section’s attendance';
export const TEACHER_EDIT_WINDOW =
  'Teachers can change only today’s or yesterday’s attendance. Ask a school admin.';
export const FUTURE_DATE = 'Attendance can’t be marked for a future date';

/** One letter per status in month strings. */
const CODE: Record<AttendanceStatus, string> = {
  PRESENT: 'P',
  ABSENT: 'A',
  LATE: 'L',
  HALF_DAY: 'H',
  LEAVE: 'V',
};

const SESSION_SELECT = {
  createdAt: true,
  updatedAt: true,
  markedBy: { select: { name: true } },
  updatedBy: { select: { name: true } },
} satisfies Prisma.AttendanceSessionSelect;

type SessionRow = Prisma.AttendanceSessionGetPayload<{
  select: typeof SESSION_SELECT;
}>;

function toSession(s: SessionRow): SessionInfoDto {
  return {
    markedBy: s.markedBy?.name ?? null,
    markedAt: s.createdAt,
    updatedBy: s.updatedBy?.name ?? null,
    updatedAt: s.updatedAt,
  };
}

function emptyCounts(): StatusCountsDto {
  return { PRESENT: 0, ABSENT: 0, LATE: 0, HALF_DAY: 0, LEAVE: 0 };
}

const isAdmin = (u: AuthUser) => u.roles.includes('SCHOOL_ADMIN');

function toNote(d: DayInfo): CalendarNoteDto | null {
  return d.status === DayStatus.WORKING && d.title === null
    ? null
    : { status: d.status, title: d.title };
}

function toMonthDays(days: DayInfo[]): MonthSpecialDayDto[] {
  return days.map((d) => ({
    day: Number(d.date.slice(8, 10)),
    status: d.status,
    title: d.title,
  }));
}

/** 409 message for a register on a closed day. */
export function closedMessage(d: DayInfo): string {
  return d.status === DayStatus.HOLIDAY
    ? `${d.title} is a holiday: attendance isn’t taken on holidays`
    : 'This is a weekly off: attendance isn’t taken on weekly offs';
}

/** First and last day of "YYYY-MM", and its length. */
export function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(days).padStart(2, '0')}`,
    days,
  };
}

/** Teachers may save today and yesterday; admins any day up to today. */
export function canEditDate(
  user: AuthUser,
  date: string,
  today = todayInSchool(),
): boolean {
  if (date > today) return false;
  return isAdmin(user) || date >= addDays(today, -1);
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calendar: CalendarService,
  ) {}

  /** The register of a section on a day: every student in roll order with their mark, if any. */
  async register(
    user: AuthUser,
    classId: string,
    date: string,
  ): Promise<RegisterDto> {
    const cls = await this.sectionFor(user, classId);
    this.assertDate(date, cls.academicYear);
    const day = toDateOnly(date);

    const [students, session, calendarDay] = await Promise.all([
      this.prisma.student.findMany({
        where: this.inRegister(user.schoolId, classId, { equals: day }),
        select: {
          id: true,
          name: true,
          rollNo: true,
          attendance: {
            where: { date: day },
            select: { status: true, remark: true },
          },
        },
        orderBy: [{ rollNo: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
      }),
      this.prisma.attendanceSession.findUnique({
        where: { classId_date: { classId, date: day } },
        select: SESSION_SELECT,
      }),
      this.calendar.dayFor(user.schoolId, date, cls.gradeId),
    ]);

    return {
      date,
      calendar: toNote(calendarDay),
      canEdit: canEditDate(user, date),
      session: session && toSession(session),
      students: students.map(({ attendance: [a], ...s }) => ({
        ...s,
        status: a?.status ?? null,
        remark: a?.remark ?? null,
      })),
    };
  }

  /** Saves the whole register in one transaction. Saving again replaces the marks (it's idempotent). */
  async save(user: AuthUser, dto: SaveRegisterDto): Promise<SessionInfoDto> {
    const cls = await this.sectionFor(user, dto.classId);
    this.assertDate(dto.date, cls.academicYear);
    if (!canEditDate(user, dto.date))
      throw new ForbiddenException(TEACHER_EDIT_WINDOW);
    const calendarDay = await this.calendar.dayFor(
      user.schoolId,
      dto.date,
      cls.gradeId,
    );
    if (CLOSED.includes(calendarDay.status))
      throw new ConflictException(closedMessage(calendarDay));
    const day = toDateOnly(dto.date);

    const expected = await this.prisma.student.findMany({
      where: this.inRegister(user.schoolId, dto.classId, { equals: day }),
      select: { id: true },
    });
    const allowed = new Set(expected.map((s) => s.id));
    const seen = new Set<string>();
    for (const e of dto.entries) {
      if (seen.has(e.studentId))
        throw new BadRequestException(
          'A student appears twice in the register',
        );
      if (!allowed.has(e.studentId))
        throw new BadRequestException(
          'A student in the register isn’t in this section',
        );
      seen.add(e.studentId);
    }
    if (seen.size !== allowed.size)
      throw new BadRequestException(
        'Mark every student in the register before saving',
      );

    const ids = [...seen];
    const session = await this.prisma.$transaction(async (tx) => {
      await tx.attendance.deleteMany({
        where: { schoolId: user.schoolId, date: day, studentId: { in: ids } },
      });
      await tx.attendance.createMany({
        data: dto.entries.map((e) => ({
          schoolId: user.schoolId,
          classId: dto.classId,
          studentId: e.studentId,
          date: day,
          status: e.status,
          remark: e.remark ?? null,
        })),
      });
      return tx.attendanceSession.upsert({
        where: { classId_date: { classId: dto.classId, date: day } },
        create: {
          schoolId: user.schoolId,
          classId: dto.classId,
          date: day,
          markedById: user.id,
        },
        update: { updatedById: user.id },
        select: SESSION_SELECT,
      });
    });
    return toSession(session);
  }

  /** Whole school on one day: each section's counts and who took it, plus the absentees. */
  async day(schoolId: string, date: string): Promise<DaySummaryDto> {
    if (date > todayInSchool()) throw new BadRequestException(FUTURE_DATE);
    const day = toDateOnly(date);

    const year =
      (await this.prisma.academicYear.findFirst({
        where: { schoolId, startDate: { lte: day }, endDate: { gte: day } },
        select: { id: true },
      })) ??
      (await this.prisma.academicYear.findFirst({
        where: { schoolId, isCurrent: true },
        select: { id: true },
      }));
    if (!year) return { date, sections: [], absentees: [], calendar: null };

    const [classes, sessions, counts, absent, calendarDay] = await Promise.all([
      this.prisma.class.findMany({
        where: { schoolId, academicYearId: year.id },
        select: {
          id: true,
          section: true,
          grade: { select: { name: true } },
          classTeacher: { select: { name: true } },
          _count: {
            select: { students: { where: { status: StudentStatus.ACTIVE } } },
          },
        },
        orderBy: [{ grade: { displayOrder: 'asc' } }, { section: 'asc' }],
      }),
      this.prisma.attendanceSession.findMany({
        where: { schoolId, date: day },
        select: { classId: true, ...SESSION_SELECT },
      }),
      this.prisma.attendance.groupBy({
        by: ['classId', 'status'],
        where: { schoolId, date: day },
        _count: { _all: true },
      }),
      this.prisma.attendance.findMany({
        where: { schoolId, date: day, status: AttendanceStatus.ABSENT },
        select: {
          classId: true,
          remark: true,
          student: {
            select: {
              id: true,
              name: true,
              rollNo: true,
              guardians: {
                where: { isPrimary: true },
                select: { name: true, relation: true, mobile: true },
                take: 1,
              },
            },
          },
        },
        orderBy: [{ student: { rollNo: { sort: 'asc', nulls: 'last' } } }],
      }),
      this.calendar.dayFor(schoolId, date, null),
    ]);

    const sessionBy = new Map(sessions.map((s) => [s.classId, toSession(s)]));
    const countsBy = new Map<string, StatusCountsDto>();
    for (const c of counts) {
      const row = countsBy.get(c.classId) ?? emptyCounts();
      row[c.status] = c._count._all;
      countsBy.set(c.classId, row);
    }

    return {
      date,
      calendar: toNote(calendarDay),
      sections: classes.map((c) => ({
        id: c.id,
        name: `${c.grade.name}-${c.section}`,
        classTeacher: c.classTeacher?.name ?? null,
        strength: c._count.students,
        session: sessionBy.get(c.id) ?? null,
        counts: countsBy.get(c.id) ?? emptyCounts(),
      })),
      absentees: absent.map(
        ({
          classId,
          remark,
          student: {
            guardians: [g],
            ...s
          },
        }) => ({
          ...s,
          classId,
          remark,
          guardian: g
            ? { name: g.name, relation: g.relation, mobile: g.mobile }
            : null,
        }),
      ),
    };
  }

  /** A section's month as one string of marks per student. */
  async classMonth(
    user: AuthUser,
    classId: string,
    month: string,
  ): Promise<ClassMonthDto> {
    const cls = await this.sectionFor(user, classId);
    const { from, to, days } = monthRange(month);
    const range = { gte: toDateOnly(from), lte: toDateOnly(to) };

    const [students, rows, sessions, special] = await Promise.all([
      this.prisma.student.findMany({
        where: this.inRegister(user.schoolId, classId, range),
        select: { id: true, name: true, rollNo: true },
        orderBy: [{ rollNo: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
      }),
      this.prisma.attendance.findMany({
        where: { schoolId: user.schoolId, classId, date: range },
        select: { studentId: true, date: true, status: true },
      }),
      this.prisma.attendanceSession.findMany({
        where: { schoolId: user.schoolId, classId, date: range },
        select: { date: true },
      }),
      this.monthSpecialDays(
        user.schoolId,
        cls.academicYearId,
        cls.gradeId,
        from,
        to,
        cls.academicYear,
      ),
    ]);

    const marks = new Map<string, string[]>();
    for (const r of rows) {
      const line = marks.get(r.studentId) ?? Array<string>(days).fill('-');
      line[r.date.getUTCDate() - 1] = CODE[r.status];
      marks.set(r.studentId, line);
    }
    const blank = '-'.repeat(days);
    return {
      month,
      markedDays: sessions
        .map((s) => s.date.getUTCDate())
        .sort((a, b) => a - b),
      specialDays: toMonthDays(special),
      students: students.map((s) => ({
        ...s,
        marks: marks.get(s.id)?.join('') ?? blank,
      })),
    };
  }

  /** One student's month (marks string) and their totals for the current academic year. */
  async studentMonth(
    schoolId: string,
    studentId: string,
    month: string,
  ): Promise<StudentMonthDto> {
    const student = await this.prisma.student.findFirst({
      where: { id: studentId, schoolId },
      select: {
        class: {
          select: {
            gradeId: true,
            academicYearId: true,
            academicYear: { select: { startDate: true, endDate: true } },
          },
        },
      },
    });
    if (!student) throw new NotFoundException('Student not found');
    const { from, to, days } = monthRange(month);
    const { gradeId, academicYearId, academicYear: yr } = student.class;

    // Marks on days later made holidays or weekly offs are kept but don't count
    const yearSpecial = await this.calendar.specialDays(
      schoolId,
      academicYearId,
      fromDateOnly(yr.startDate),
      [fromDateOnly(yr.endDate), todayInSchool()].sort()[0],
      gradeId,
    );
    const closed = yearSpecial
      .filter((d) => CLOSED.includes(d.status))
      .map((d) => toDateOnly(d.date));

    const [rows, totals, special] = await Promise.all([
      this.prisma.attendance.findMany({
        where: {
          schoolId,
          studentId,
          date: { gte: toDateOnly(from), lte: toDateOnly(to) },
        },
        select: { date: true, status: true },
      }),
      this.prisma.attendance.groupBy({
        by: ['status'],
        where: {
          schoolId,
          studentId,
          date: { gte: yr.startDate, lte: yr.endDate, notIn: closed },
        },
        _count: { _all: true },
      }),
      this.monthSpecialDays(schoolId, academicYearId, gradeId, from, to, yr),
    ]);

    const line = Array<string>(days).fill('-');
    for (const r of rows) line[r.date.getUTCDate() - 1] = CODE[r.status];
    const year = emptyCounts();
    for (const t of totals) year[t.status] = t._count._all;
    return {
      month,
      marks: line.join(''),
      year,
      specialDays: toMonthDays(special),
    };
  }

  // ───────────── helpers ─────────────

  /** Special days of a month, clipped to the academic year. */
  private monthSpecialDays(
    schoolId: string,
    academicYearId: string,
    gradeId: string,
    from: string,
    to: string,
    year: { startDate: Date; endDate: Date },
  ): Promise<DayInfo[]> {
    const start = fromDateOnly(year.startDate);
    const end = fromDateOnly(year.endDate);
    return this.calendar.specialDays(
      schoolId,
      academicYearId,
      from > start ? from : start,
      to < end ? to : end,
      gradeId,
    );
  }

  /** Students listed in a section's register: its active students, plus anyone already marked there in the range. */
  private inRegister(
    schoolId: string,
    classId: string,
    date: Prisma.DateTimeFilter,
  ): Prisma.StudentWhereInput {
    return {
      schoolId,
      OR: [
        { classId, status: StudentStatus.ACTIVE },
        { attendance: { some: { classId, date } } },
      ],
    };
  }

  /** Loads the section; only a school admin or its class teacher may use it. */
  private async sectionFor(user: AuthUser, classId: string) {
    const cls = await this.prisma.class.findFirst({
      where: { id: classId, schoolId: user.schoolId },
      select: {
        classTeacherId: true,
        gradeId: true,
        academicYearId: true,
        academicYear: { select: { startDate: true, endDate: true } },
      },
    });
    if (!cls) throw new NotFoundException('Section not found');
    if (!isAdmin(user) && cls.classTeacherId !== user.id)
      throw new ForbiddenException(NOT_CLASS_TEACHER);
    return cls;
  }

  private assertDate(date: string, year: { startDate: Date; endDate: Date }) {
    if (date > todayInSchool()) throw new BadRequestException(FUTURE_DATE);
    const start = fromDateOnly(year.startDate);
    const end = fromDateOnly(year.endDate);
    if (date < start || date > end) {
      throw new BadRequestException(
        `Pick a date inside this section’s academic year (${start} to ${end})`,
      );
    }
  }
}
