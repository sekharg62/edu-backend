import { CalendarEventType, Weekday } from '../../generated/prisma/enums.js';

/** How a single date behaves for classes and attendance. */
export const DayStatus = {
  WORKING: 'WORKING',
  WEEKLY_OFF: 'WEEKLY_OFF',
  HOLIDAY: 'HOLIDAY',
  EVENT_DAY: 'EVENT_DAY',
} as const;
export type DayStatus = (typeof DayStatus)[keyof typeof DayStatus];

/** Closed days: no classes and no attendance. */
export const CLOSED: readonly DayStatus[] = [
  DayStatus.WEEKLY_OFF,
  DayStatus.HOLIDAY,
];

/** Used when a year has no weekly-off rule yet. */
export const DEFAULT_RULE = {
  days: [Weekday.SUN],
  saturdayWeeks: [] as number[],
};

export interface RuleLite {
  effectiveFrom: string; // YYYY-MM-DD
  days: Weekday[];
  saturdayWeeks: number[];
}

export interface EventLite {
  id: string;
  title: string;
  type: CalendarEventType;
  startDate: string;
  endDate: string;
  gradeIds: string[];
  followsDay: Weekday | null;
}

export interface DayInfo {
  date: string;
  status: DayStatus;
  /** Whose timetable runs that day; null when there are no regular periods. */
  timetableDay: Weekday | null;
  /** Why the day isn't a plain working day ("Diwali", "Weekly off"); null for a plain working day. */
  title: string | null;
  /** Every entry on this date, including notes and entries for only some classes. */
  eventIds: string[];
}

const WEEKDAYS: Weekday[] = [
  Weekday.SUN,
  Weekday.MON,
  Weekday.TUE,
  Weekday.WED,
  Weekday.THU,
  Weekday.FRI,
  Weekday.SAT,
];

export function weekdayOf(date: string): Weekday {
  return WEEKDAYS[new Date(`${date}T00:00:00.000Z`).getUTCDay()];
}

/** The rule in force on a date: the latest one starting on or before it (rules sorted by effectiveFrom); Sunday-only before any rule. */
export function ruleOn(
  date: string,
  rules: RuleLite[],
): Pick<RuleLite, 'days' | 'saturdayWeeks'> {
  let rule: Pick<RuleLite, 'days' | 'saturdayWeeks'> | null = null;
  for (const r of rules) if (r.effectiveFrom <= date) rule = r;
  return rule ?? DEFAULT_RULE;
}

export function isWeeklyOff(
  date: string,
  rule: Pick<RuleLite, 'days' | 'saturdayWeeks'>,
): boolean {
  const day = weekdayOf(date);
  if (rule.days.includes(day)) return true;
  if (day !== Weekday.SAT) return false;
  const weekOfMonth = Math.ceil(Number(date.slice(8, 10)) / 7);
  return rule.saturdayWeeks.includes(weekOfMonth);
}

/**
 * Works out one date. `gradeId` = the class asking (attendance of a section);
 * without it, the whole school: entries for only some classes are listed but don't change the status.
 * Priority: holiday > event day > extra working day > weekly off > working.
 */
export function dayInfo(
  date: string,
  rules: RuleLite[],
  events: EventLite[],
  gradeId?: string | null,
): DayInfo {
  const onDate = events.filter((e) => e.startDate <= date && e.endDate >= date);
  const applies = (e: EventLite) =>
    e.gradeIds.length === 0 || (gradeId ? e.gradeIds.includes(gradeId) : false);
  const active = onDate.filter(applies);
  const first = (type: CalendarEventType) =>
    active.find((e) => e.type === type);
  const own = weekdayOf(date);
  const base = { date, eventIds: onDate.map((e) => e.id) };

  const holiday = first(CalendarEventType.HOLIDAY);
  if (holiday)
    return {
      ...base,
      status: DayStatus.HOLIDAY,
      timetableDay: null,
      title: holiday.title,
    };
  const event = first(CalendarEventType.EVENT_DAY);
  if (event)
    return {
      ...base,
      status: DayStatus.EVENT_DAY,
      timetableDay: null,
      title: event.title,
    };
  const extra = first(CalendarEventType.WORKING_DAY);
  if (extra)
    return {
      ...base,
      status: DayStatus.WORKING,
      timetableDay: extra.followsDay ?? own,
      title: extra.title,
    };
  if (isWeeklyOff(date, ruleOn(date, rules)))
    return {
      ...base,
      status: DayStatus.WEEKLY_OFF,
      timetableDay: null,
      title: 'Weekly off',
    };
  return { ...base, status: DayStatus.WORKING, timetableDay: own, title: null };
}

/** Every date from `from` to `to` (inclusive). */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  while (d <= end) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function buildDays(
  from: string,
  to: string,
  rules: RuleLite[],
  events: EventLite[],
  gradeId?: string | null,
) {
  return eachDate(from, to).map((d) => dayInfo(d, rules, events, gradeId));
}

/** A plain working day needs no row in API responses: the client assumes it. */
export function isPlain(day: DayInfo): boolean {
  return (
    day.status === DayStatus.WORKING &&
    day.title === null &&
    day.eventIds.length === 0
  );
}

export function countByStatus(days: DayInfo[]) {
  const totals = {
    WORKING: 0,
    WEEKLY_OFF: 0,
    HOLIDAY: 0,
    EVENT_DAY: 0,
  } satisfies Record<DayStatus, number>;
  for (const d of days) totals[d.status] += 1;
  return totals;
}
