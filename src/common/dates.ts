/** "2026-04-01" → Date at UTC midnight (for @db.Date columns). null/undefined pass through. */
export function toDateOnly(value: string): Date;
export function toDateOnly(value: string | undefined): Date | undefined;
export function toDateOnly(value: string | null | undefined): Date | null | undefined;
export function toDateOnly(value: string | null | undefined) {
  return value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00.000Z`);
}

/** "08:30" → Date on 1970-01-01 UTC (for @db.Time columns). */
export function toTimeOfDay(value: string): Date {
  return new Date(`1970-01-01T${value}:00.000Z`);
}

/** Date from a @db.Time column → "08:30". */
export function fromTimeOfDay(value: Date): string {
  return value.toISOString().slice(11, 16);
}

/** Schools are in India: "today" is the calendar date in Asia/Kolkata, as YYYY-MM-DD. */
export function todayInSchool(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

/** "2026-12-20" + n days → "2026-12-21". */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Date from a @db.Date column → "2026-12-20". */
export function fromDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}
