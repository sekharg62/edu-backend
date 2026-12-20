import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { TimetableService } from './timetable.service.js';

const row = {
  id: 'e1',
  day: 'MON',
  periodId: 'p1',
  room: null,
  class: { id: 'c1', section: 'A', grade: { name: '5' } },
  subject: { id: 's1', name: 'Mathematics', code: 'MATH' },
  teacher: { id: 't1', name: 'Amit Das' },
};

function setup(currentYear: { id: string } | null) {
  const findMany = vi.fn().mockResolvedValue([row]);
  const prisma = {
    academicYear: { findFirst: vi.fn().mockResolvedValue(currentYear) },
    timetableEntry: { findMany },
  } as unknown as PrismaService;
  return { service: new TimetableService(prisma), findMany };
}

describe('TimetableService.forSchool', () => {
  it('returns every section’s entries for the current year, scoped to the school', async () => {
    const { service, findMany } = setup({ id: 'y1' });
    const result = await service.forSchool('s1');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { schoolId: 's1', academicYearId: 'y1' } }));
    expect(result).toEqual([
      { id: 'e1', day: 'MON', periodId: 'p1', room: null, class: { id: 'c1', name: '5-A' }, subject: row.subject, teacher: row.teacher },
    ]);
  });

  it('returns nothing when the school has no current year', async () => {
    const { service, findMany } = setup(null);
    expect(await service.forSchool('s1')).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});
