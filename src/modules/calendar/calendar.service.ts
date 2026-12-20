import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { fromDateOnly, toDateOnly, todayInSchool } from '../../common/dates.js';
import type {
  CalendarEvent,
  WeeklyOffRule,
} from '../../generated/prisma/client.js';
import { CalendarEventType } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import {
  buildDays,
  CLOSED,
  countByStatus,
  dayInfo,
  type DayInfo,
  eachDate,
  type EventLite,
  isPlain,
  type RuleLite,
} from './calendar.logic.js';
import type {
  CalendarDto,
  CalendarEventDto,
  CalendarQueryDto,
  CreateCalendarEventDto,
  SaveWeeklyOffRuleDto,
  UpdateCalendarEventDto,
  WeeklyOffRuleDto,
} from './dto/calendar.dto.js';

/** errorCode of the 409 sent when a change would close a day that already has attendance. */
export const ATTENDANCE_TAKEN = 'ATTENDANCE_TAKEN';

type Year = { id: string; name: string; startDate: string; endDate: string };

const YEAR_SELECT = {
  id: true,
  name: true,
  startDate: true,
  endDate: true,
} as const;

function toYear(y: {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
}): Year {
  return {
    id: y.id,
    name: y.name,
    startDate: fromDateOnly(y.startDate),
    endDate: fromDateOnly(y.endDate),
  };
}

function toEvent(e: CalendarEvent): CalendarEventDto & EventLite {
  return {
    id: e.id,
    title: e.title,
    type: e.type,
    startDate: fromDateOnly(e.startDate),
    endDate: fromDateOnly(e.endDate),
    gradeIds: e.gradeIds,
    followsDay: e.followsDay,
    description: e.description,
  };
}

function toRule(r: WeeklyOffRule): WeeklyOffRuleDto & RuleLite {
  return {
    id: r.id,
    effectiveFrom: fromDateOnly(r.effectiveFrom),
    days: r.days,
    saturdayWeeks: [...r.saturdayWeeks].sort((a, b) => a - b),
  };
}

/** "2026-08-15" → "15 Aug". */
function short(date: string) {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  // ───────────── Reading ─────────────

  /** Days of a range (default: the whole current year) that aren't plain working days, the entries in it, and totals. */
  async calendar(schoolId: string, q: CalendarQueryDto): Promise<CalendarDto> {
    const year = await this.findYear(schoolId, q.academicYearId);
    const from = q.from && q.from > year.startDate ? q.from : year.startDate;
    const to = q.to && q.to < year.endDate ? q.to : year.endDate;
    if (from > to)
      throw new BadRequestException('That range is outside the academic year');

    const { rules, events } = await this.load(schoolId, year.id, from, to);
    const days = buildDays(from, to, rules, events);
    return {
      academicYear: year,
      from,
      to,
      days: days.filter((d) => !isPlain(d)),
      events,
      totals: countByStatus(days),
    };
  }

  /** One date as a section of `gradeId` sees it. A date outside every academic year counts as a plain day. */
  async dayFor(
    schoolId: string,
    date: string,
    gradeId: string | null,
  ): Promise<DayInfo> {
    const year = await this.prisma.academicYear.findFirst({
      where: {
        schoolId,
        startDate: { lte: toDateOnly(date) },
        endDate: { gte: toDateOnly(date) },
      },
      select: { id: true },
    });
    if (!year) return dayInfo(date, [], [], gradeId);
    const { rules, events } = await this.load(schoolId, year.id, date, date);
    return dayInfo(date, rules, events, gradeId);
  }

  /** Days in a range (inside one year) that aren't plain working days, as a section of `gradeId` sees them. */
  async specialDays(
    schoolId: string,
    academicYearId: string,
    from: string,
    to: string,
    gradeId: string | null,
  ): Promise<DayInfo[]> {
    if (from > to) return [];
    const { rules, events } = await this.load(
      schoolId,
      academicYearId,
      from,
      to,
    );
    return buildDays(from, to, rules, events, gradeId).filter(
      (d) => !isPlain(d),
    );
  }

  // ───────────── Entries ─────────────

  async createEvent(
    user: AuthUser,
    dto: CreateCalendarEventDto,
  ): Promise<CalendarEventDto> {
    const year = await this.findYear(user.schoolId, dto.academicYearId);
    const data = await this.validEvent(user.schoolId, year, {
      title: dto.title,
      type: dto.type,
      startDate: dto.startDate,
      endDate: dto.endDate ?? dto.startDate,
      gradeIds: dto.gradeIds ?? [],
      followsDay: dto.followsDay ?? null,
      description: dto.description ?? null,
    });
    if (data.type === CalendarEventType.HOLIDAY) {
      await this.assertNoAttendance(
        user.schoolId,
        this.pastDates(data.startDate, data.endDate),
        data.gradeIds,
        dto.confirm,
      );
    }
    const row = await this.prisma.calendarEvent.create({
      data: {
        ...data,
        startDate: toDateOnly(data.startDate),
        endDate: toDateOnly(data.endDate),
        schoolId: user.schoolId,
        academicYearId: year.id,
        createdById: user.id,
      },
    });
    return toEvent(row);
  }

  async updateEvent(
    schoolId: string,
    id: string,
    dto: UpdateCalendarEventDto,
  ): Promise<CalendarEventDto> {
    const current = await this.prisma.calendarEvent.findFirst({
      where: { id, schoolId },
      include: { academicYear: { select: YEAR_SELECT } },
    });
    if (!current) throw new NotFoundException('Calendar entry not found');
    const was = toEvent(current);
    const type = dto.type ?? was.type;
    const startDate = dto.startDate ?? was.startDate;
    const data = await this.validEvent(schoolId, toYear(current.academicYear), {
      title: dto.title ?? was.title,
      type,
      startDate,
      // Moving a one-day entry moves its end too
      endDate:
        dto.endDate ??
        (dto.startDate && was.startDate === was.endDate
          ? startDate
          : was.endDate),
      gradeIds: dto.gradeIds ?? was.gradeIds,
      followsDay:
        type === CalendarEventType.WORKING_DAY
          ? (dto.followsDay ?? was.followsDay)
          : null,
      description:
        dto.description === undefined ? was.description : dto.description,
    });
    if (data.type === CalendarEventType.HOLIDAY) {
      // Only days this change newly closes need a confirmation
      const wasClosed =
        was.type === CalendarEventType.HOLIDAY && was.gradeIds.length === 0;
      const before = new Set(
        wasClosed ? this.pastDates(was.startDate, was.endDate) : [],
      );
      const fresh = this.pastDates(data.startDate, data.endDate).filter(
        (d) => !before.has(d),
      );
      await this.assertNoAttendance(
        schoolId,
        fresh,
        data.gradeIds,
        dto.confirm,
      );
    }
    const row = await this.prisma.calendarEvent.update({
      where: { id },
      data: {
        ...data,
        startDate: toDateOnly(data.startDate),
        endDate: toDateOnly(data.endDate),
      },
    });
    return toEvent(row);
  }

  async removeEvent(schoolId: string, id: string): Promise<void> {
    const { count } = await this.prisma.calendarEvent.deleteMany({
      where: { id, schoolId },
    });
    if (!count) throw new NotFoundException('Calendar entry not found');
  }

  // ───────────── Weekly offs ─────────────

  async rules(
    schoolId: string,
    academicYearId: string,
  ): Promise<WeeklyOffRuleDto[]> {
    await this.findYear(schoolId, academicYearId);
    const rows = await this.prisma.weeklyOffRule.findMany({
      where: { schoolId, academicYearId },
      orderBy: { effectiveFrom: 'asc' },
    });
    return rows.map(toRule);
  }

  /** Sets the weekly offs from a date (replaces a rule starting the same day). */
  async saveRule(
    schoolId: string,
    dto: SaveWeeklyOffRuleDto,
  ): Promise<WeeklyOffRuleDto> {
    const year = await this.findYear(schoolId, dto.academicYearId);
    if (
      dto.effectiveFrom < year.startDate ||
      dto.effectiveFrom > year.endDate
    ) {
      throw new BadRequestException(
        `Pick a date inside ${year.name} (${short(year.startDate)} – ${short(year.endDate)})`,
      );
    }

    // Which past days become weekly offs under the new rules?
    const lastPast = [todayInSchool(), year.endDate].sort()[0];
    if (dto.effectiveFrom <= lastPast) {
      const { rules, events } = await this.load(
        schoolId,
        year.id,
        dto.effectiveFrom,
        lastPast,
      );
      const next = [
        ...rules.filter((r) => r.effectiveFrom !== dto.effectiveFrom),
        {
          effectiveFrom: dto.effectiveFrom,
          days: dto.days,
          saturdayWeeks: dto.saturdayWeeks,
        },
      ].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
      const before = buildDays(dto.effectiveFrom, lastPast, rules, events);
      const after = buildDays(dto.effectiveFrom, lastPast, next, events);
      const fresh = after
        .filter(
          (d, i) =>
            CLOSED.includes(d.status) && !CLOSED.includes(before[i].status),
        )
        .map((d) => d.date);
      await this.assertNoAttendance(schoolId, fresh, [], dto.confirm);
    }

    const values = {
      days: dto.days,
      saturdayWeeks: [...dto.saturdayWeeks].sort((a, b) => a - b),
    };
    const row = await this.prisma.weeklyOffRule.upsert({
      where: {
        academicYearId_effectiveFrom: {
          academicYearId: year.id,
          effectiveFrom: toDateOnly(dto.effectiveFrom),
        },
      },
      create: {
        schoolId,
        academicYearId: year.id,
        effectiveFrom: toDateOnly(dto.effectiveFrom),
        ...values,
      },
      update: values,
    });
    return toRule(row);
  }

  async removeRule(schoolId: string, id: string): Promise<void> {
    const { count } = await this.prisma.weeklyOffRule.deleteMany({
      where: { id, schoolId },
    });
    if (!count) throw new NotFoundException('Weekly-off rule not found');
  }

  // ───────────── helpers ─────────────

  private async findYear(schoolId: string, id?: string): Promise<Year> {
    const year = await this.prisma.academicYear.findFirst({
      where: id ? { id, schoolId } : { schoolId, isCurrent: true },
      select: YEAR_SELECT,
    });
    if (!year)
      throw new NotFoundException(
        id
          ? 'Academic year not found'
          : 'No current academic year. Create one in Academic setup.',
      );
    return toYear(year);
  }

  /** A year's weekly-off rules and the entries overlapping [from, to]. */
  private async load(
    schoolId: string,
    academicYearId: string,
    from: string,
    to: string,
  ) {
    const [rules, events] = await Promise.all([
      this.prisma.weeklyOffRule.findMany({
        where: { schoolId, academicYearId },
        orderBy: { effectiveFrom: 'asc' },
      }),
      this.prisma.calendarEvent.findMany({
        where: {
          schoolId,
          academicYearId,
          startDate: { lte: toDateOnly(to) },
          endDate: { gte: toDateOnly(from) },
        },
        orderBy: [{ startDate: 'asc' }, { title: 'asc' }],
      }),
    ]);
    return { rules: rules.map(toRule), events: events.map(toEvent) };
  }

  private async validEvent(
    schoolId: string,
    year: Year,
    e: Omit<CalendarEventDto, 'id'>,
  ): Promise<Omit<CalendarEventDto, 'id'>> {
    if (e.endDate < e.startDate)
      throw new BadRequestException(
        'The end date can’t be before the start date',
      );
    if (e.startDate < year.startDate || e.endDate > year.endDate) {
      throw new BadRequestException(
        `Keep the dates inside ${year.name} (${short(year.startDate)} – ${short(year.endDate)})`,
      );
    }
    if (e.type === CalendarEventType.WORKING_DAY && !e.followsDay) {
      throw new BadRequestException(
        'Choose which day’s timetable the extra working day follows',
      );
    }
    const gradeIds = [...new Set(e.gradeIds)];
    if (gradeIds.length) {
      const found = await this.prisma.grade.count({
        where: { schoolId, id: { in: gradeIds } },
      });
      if (found !== gradeIds.length)
        throw new BadRequestException(
          'One of the chosen classes doesn’t exist',
        );
    }
    return {
      ...e,
      gradeIds,
      followsDay:
        e.type === CalendarEventType.WORKING_DAY ? e.followsDay : null,
    };
  }

  /** Dates from..to that are today or earlier (only those can have attendance). */
  private pastDates(from: string, to: string): string[] {
    const today = todayInSchool();
    if (from > today) return [];
    return eachDate(from, to < today ? to : today);
  }

  /** 409 if attendance was taken on any of these dates (for these classes), unless confirmed. */
  private async assertNoAttendance(
    schoolId: string,
    dates: string[],
    gradeIds: string[],
    confirm?: boolean,
  ) {
    if (confirm || dates.length === 0) return;
    const sessions = await this.prisma.attendanceSession.findMany({
      where: {
        schoolId,
        date: { in: dates.map((d) => toDateOnly(d)) },
        ...(gradeIds.length ? { class: { gradeId: { in: gradeIds } } } : {}),
      },
      select: { date: true },
    });
    if (!sessions.length) return;
    const days = [...new Set(sessions.map((s) => fromDateOnly(s.date)))].sort();
    const list =
      days.slice(0, 3).map(short).join(', ') +
      (days.length > 3 ? ` and ${days.length - 3} more` : '');
    throw new ConflictException({
      statusCode: 409,
      errorCode: ATTENDANCE_TAKEN,
      message: `Attendance was already taken on ${list} (${sessions.length} register${sessions.length === 1 ? '' : 's'}). It will be kept but won’t count towards attendance %. Save again to confirm.`,
    });
  }
}
