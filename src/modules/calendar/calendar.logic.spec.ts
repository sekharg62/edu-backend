import { describe, expect, it } from 'vitest';
import {
  buildDays,
  countByStatus,
  dayInfo,
  type EventLite,
  isPlain,
  isWeeklyOff,
  ruleOn,
  type RuleLite,
} from './calendar.logic.js';

const ev = (
  e: Partial<EventLite> & Pick<EventLite, 'type' | 'startDate'>,
): EventLite => ({
  id: e.title ?? e.startDate,
  title: e.title ?? 'Entry',
  endDate: e.startDate,
  gradeIds: [],
  followsDay: null,
  ...e,
});

describe('weekly offs', () => {
  it('defaults to Sunday off when a year has no rule', () => {
    expect(dayInfo('2026-12-20', [], []).status).toBe('WEEKLY_OFF'); // Sunday
    expect(dayInfo('2026-12-19', [], []).status).toBe('WORKING'); // Saturday
  });

  it('turns off the chosen Saturdays by week of the month', () => {
    const rule = { days: ['SUN' as const], saturdayWeeks: [2, 4] };
    expect(isWeeklyOff('2026-12-05', rule)).toBe(false); // 1st Saturday
    expect(isWeeklyOff('2026-12-12', rule)).toBe(true); // 2nd
    expect(isWeeklyOff('2026-12-19', rule)).toBe(false); // 3rd
    expect(isWeeklyOff('2026-12-26', rule)).toBe(true); // 4th
  });

  it('applies a mid-year change only from its date', () => {
    const rules: RuleLite[] = [
      { effectiveFrom: '2026-01-01', days: ['SUN'], saturdayWeeks: [] },
      { effectiveFrom: '2026-07-01', days: ['SUN'], saturdayWeeks: [2, 4] },
    ];
    expect(ruleOn('2026-06-30', rules).saturdayWeeks).toEqual([]);
    expect(dayInfo('2026-06-13', rules, []).status).toBe('WORKING'); // 2nd Sat, before the change
    expect(dayInfo('2026-07-11', rules, []).status).toBe('WEEKLY_OFF'); // 2nd Sat, after
  });

  it('uses Sunday-only before the first rule', () => {
    const rules: RuleLite[] = [
      { effectiveFrom: '2026-07-01', days: ['SUN', 'SAT'], saturdayWeeks: [] },
    ];
    expect(dayInfo('2026-06-06', rules, []).status).toBe('WORKING');
    expect(dayInfo('2026-07-04', rules, []).status).toBe('WEEKLY_OFF');
  });
});

describe('entries', () => {
  it('a holiday range closes every day in it', () => {
    const days = buildDays(
      '2026-10-15',
      '2026-10-25',
      [],
      [
        ev({
          type: 'HOLIDAY',
          title: 'Puja vacation',
          startDate: '2026-10-16',
          endDate: '2026-10-24',
        }),
      ],
    );
    expect(days.filter((d) => d.status === 'HOLIDAY')).toHaveLength(9);
    expect(days.find((d) => d.date === '2026-10-18')?.title).toBe(
      'Puja vacation',
    ); // a Sunday inside counts as holiday
  });

  it('an event day has no periods even on a weekly off', () => {
    const d = dayInfo(
      '2026-08-15',
      [
        {
          effectiveFrom: '2026-01-01',
          days: ['SUN', 'SAT'],
          saturdayWeeks: [],
        },
      ],
      [
        ev({
          type: 'EVENT_DAY',
          title: 'Independence Day',
          startDate: '2026-08-15',
        }),
      ],
    );
    expect(d).toMatchObject({
      status: 'EVENT_DAY',
      timetableDay: null,
      title: 'Independence Day',
    });
  });

  it('an extra working day opens a weekly off with another day’s timetable', () => {
    const d = dayInfo(
      '2026-12-20',
      [],
      [
        ev({
          type: 'WORKING_DAY',
          title: 'Make-up day',
          startDate: '2026-12-20',
          followsDay: 'MON',
        }),
      ],
    );
    expect(d).toMatchObject({
      status: 'WORKING',
      timetableDay: 'MON',
      title: 'Make-up day',
    });
  });

  it('a holiday beats an event day and an extra working day', () => {
    const d = dayInfo(
      '2026-11-09',
      [],
      [
        ev({ type: 'EVENT_DAY', title: 'Fete', startDate: '2026-11-09' }),
        ev({
          type: 'HOLIDAY',
          title: 'Kali Puja',
          startDate: '2026-11-08',
          endDate: '2026-11-11',
        }),
        ev({
          type: 'WORKING_DAY',
          title: 'Extra',
          startDate: '2026-11-09',
          followsDay: 'TUE',
        }),
      ],
    );
    expect(d).toMatchObject({ status: 'HOLIDAY', title: 'Kali Puja' });
    expect(d.eventIds).toHaveLength(3);
  });

  it('an entry for some classes only changes those classes', () => {
    const picnic = ev({
      type: 'HOLIDAY',
      title: 'Primary picnic',
      startDate: '2026-12-16',
      gradeIds: ['g1'],
    });
    expect(dayInfo('2026-12-16', [], [picnic], 'g1').status).toBe('HOLIDAY');
    expect(dayInfo('2026-12-16', [], [picnic], 'g9').status).toBe('WORKING');
    const schoolWide = dayInfo('2026-12-16', [], [picnic]);
    expect(schoolWide.status).toBe('WORKING');
    expect(isPlain(schoolWide)).toBe(false); // still listed on the calendar
  });

  it('notes keep the day working', () => {
    const d = dayInfo(
      '2026-12-19',
      [],
      [ev({ type: 'INFO', title: 'PTM', startDate: '2026-12-19' })],
    );
    expect(d).toMatchObject({
      status: 'WORKING',
      timetableDay: 'SAT',
      title: null,
      eventIds: ['PTM'],
    });
  });

  it('counts the kinds of day in a range', () => {
    const totals = countByStatus(
      buildDays(
        '2026-12-01',
        '2026-12-31',
        [],
        [
          ev({
            type: 'HOLIDAY',
            title: 'Winter',
            startDate: '2026-12-24',
            endDate: '2026-12-31',
          }),
        ],
      ),
    );
    expect(totals).toEqual({
      WORKING: 20,
      WEEKLY_OFF: 3,
      HOLIDAY: 8,
      EVENT_DAY: 0,
    }); // 27 Dec is a Sunday inside the holiday
  });
});
