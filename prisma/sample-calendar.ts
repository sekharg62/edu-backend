/**
 * A sample school calendar for 2026 (and Jan–Mar 2027), based on West Bengal holidays.
 * Festival dates move every year and differ by state: schools check and edit these in the app.
 * Used by the demo seed; not part of any migration.
 */
import type { CalendarEventType, PrismaClient, Weekday } from '../src/generated/prisma/client.js';
import { toDateOnly } from '../src/common/dates.js';

interface SampleRule {
  from: string;
  days: Weekday[];
  saturdayWeeks: number[];
}

interface SampleEntry {
  title: string;
  type: CalendarEventType;
  start: string;
  end?: string;
  followsDay?: Weekday;
  /** Only these classes (grade names); empty = whole school. */
  grades?: string[];
  description?: string;
}

/** Sunday off; from the April session, 2nd and 4th Saturdays too. */
export const SAMPLE_RULES: SampleRule[] = [
  { from: '2026-01-01', days: ['SUN'], saturdayWeeks: [] },
  { from: '2026-04-01', days: ['SUN'], saturdayWeeks: [2, 4] },
];

export const SAMPLE_ENTRIES: SampleEntry[] = [
  { title: 'New Year’s Day', type: 'HOLIDAY', start: '2026-01-01' },
  { title: 'Swami Vivekananda Jayanti', type: 'EVENT_DAY', start: '2026-01-12', description: 'National Youth Day assembly' },
  { title: 'Netaji Jayanti & Saraswati Puja', type: 'EVENT_DAY', start: '2026-01-23', description: 'Puja in the school hall' },
  { title: 'Republic Day', type: 'EVENT_DAY', start: '2026-01-26', description: 'Flag hoisting at 8:00 AM' },
  { title: 'Dol Jatra & Holi', type: 'HOLIDAY', start: '2026-03-03', end: '2026-03-04' },
  { title: 'Id-ul-Fitr', type: 'HOLIDAY', start: '2026-03-20' },
  { title: 'Good Friday', type: 'HOLIDAY', start: '2026-04-03' },
  { title: 'Ambedkar Jayanti & Bengali New Year', type: 'HOLIDAY', start: '2026-04-14', end: '2026-04-15' },
  { title: 'May Day & Buddha Purnima', type: 'HOLIDAY', start: '2026-05-01' },
  { title: 'Rabindra Jayanti', type: 'EVENT_DAY', start: '2026-05-09', description: 'Cultural programme' },
  { title: 'Summer vacation', type: 'HOLIDAY', start: '2026-05-11', end: '2026-06-06' },
  { title: 'Muharram', type: 'HOLIDAY', start: '2026-06-26' },
  { title: 'Independence Day', type: 'EVENT_DAY', start: '2026-08-15', description: 'Flag hoisting and march past' },
  { title: 'Fateha-Dwaz-Daham', type: 'HOLIDAY', start: '2026-08-26' },
  { title: 'Janmashtami', type: 'HOLIDAY', start: '2026-09-04' },
  { title: 'Teachers’ Day', type: 'EVENT_DAY', start: '2026-09-05', description: 'Students host the programme' },
  { title: 'Half-yearly exams', type: 'INFO', start: '2026-09-14', end: '2026-09-25' },
  { title: 'Gandhi Jayanti', type: 'EVENT_DAY', start: '2026-10-02', description: 'Cleanliness drive' },
  { title: 'Mahalaya', type: 'HOLIDAY', start: '2026-10-10' },
  { title: 'Puja vacation', type: 'HOLIDAY', start: '2026-10-16', end: '2026-10-31', description: 'Durga Puja and Lakshmi Puja' },
  { title: 'Kali Puja, Diwali & Bhai Phota', type: 'HOLIDAY', start: '2026-11-08', end: '2026-11-11' },
  { title: 'Children’s Day', type: 'EVENT_DAY', start: '2026-11-14' },
  { title: 'Annual picnic (Classes 1–4)', type: 'EVENT_DAY', start: '2026-11-21', grades: ['1', '2', '3', '4'] },
  { title: 'Guru Nanak Jayanti', type: 'HOLIDAY', start: '2026-11-24' },
  { title: 'Make-up day for Puja vacation', type: 'WORKING_DAY', start: '2026-11-28', followsDay: 'MON' },
  { title: 'Annual exams', type: 'INFO', start: '2026-12-07', end: '2026-12-18' },
  { title: 'Parent–teacher meeting', type: 'INFO', start: '2026-12-19', description: 'Report cards handed over' },
  { title: 'Winter vacation', type: 'HOLIDAY', start: '2026-12-24', end: '2026-12-31', description: 'Christmas and New Year' },
  { title: 'New Year’s Day', type: 'HOLIDAY', start: '2027-01-01' },
  { title: 'Netaji Jayanti', type: 'EVENT_DAY', start: '2027-01-23' },
  { title: 'Republic Day', type: 'EVENT_DAY', start: '2027-01-26' },
  { title: 'Saraswati Puja', type: 'EVENT_DAY', start: '2027-02-11' },
  { title: 'Annual exams', type: 'INFO', start: '2027-03-01', end: '2027-03-12' },
  { title: 'Dol Jatra & Holi', type: 'HOLIDAY', start: '2027-03-22' },
];

/**
 * Adds the sample entries and weekly offs that fall inside a year (replacing the year's calendar).
 * Returns how many rows it wrote.
 */
export async function addSampleCalendar(
  prisma: PrismaClient,
  schoolId: string,
  year: { id: string; startDate: string; endDate: string },
  createdById: string | null,
) {
  const inYear = (d: string) => d >= year.startDate && d <= year.endDate;

  // A rule starting before the year starts on its first day; a later rule on the same day wins
  const rules = new Map<string, SampleRule>();
  for (const r of SAMPLE_RULES) {
    if (r.from > year.endDate) continue;
    const from = r.from < year.startDate ? year.startDate : r.from;
    rules.set(from, { ...r, from });
  }

  const gradeRows = await prisma.grade.findMany({ where: { schoolId }, select: { id: true, name: true } });
  const gradeId = new Map(gradeRows.map((g) => [g.name, g.id]));
  const entries = SAMPLE_ENTRIES.filter((e) => inYear(e.start) && inYear(e.end ?? e.start)).map((e) => ({
    schoolId,
    academicYearId: year.id,
    title: e.title,
    type: e.type,
    startDate: toDateOnly(e.start),
    endDate: toDateOnly(e.end ?? e.start),
    gradeIds: (e.grades ?? []).map((n) => gradeId.get(n)).filter((id): id is string => !!id),
    followsDay: e.followsDay ?? null,
    description: e.description ?? null,
    createdById,
  }));

  await prisma.$transaction([
    prisma.calendarEvent.deleteMany({ where: { schoolId, academicYearId: year.id } }),
    prisma.weeklyOffRule.deleteMany({ where: { schoolId, academicYearId: year.id } }),
    prisma.weeklyOffRule.createMany({
      data: [...rules.values()].map((r) => ({
        schoolId,
        academicYearId: year.id,
        effectiveFrom: toDateOnly(r.from),
        days: r.days,
        saturdayWeeks: r.saturdayWeeks,
      })),
    }),
    prisma.calendarEvent.createMany({ data: entries }),
  ]);
  return { rules: rules.size, entries: entries.length };
}
