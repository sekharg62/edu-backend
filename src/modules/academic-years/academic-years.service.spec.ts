import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { AcademicYearsService } from './academic-years.service.js';

describe('AcademicYearsService', () => {
  it('rejects an end date on or before the start date', async () => {
    const service = new AcademicYearsService({} as PrismaService);
    await expect(service.create('s1', { name: '2026-27', startDate: '2027-03-31', endDate: '2026-04-01' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('makes the school’s first year current even if not asked', async () => {
    const tx = {
      academicYear: { updateMany: vi.fn(), create: vi.fn().mockResolvedValue({ id: 'y1' }) },
    };
    const prisma = {
      academicYear: {
        count: vi.fn().mockResolvedValue(0),
        findFirst: vi.fn().mockResolvedValue({ id: 'y1', isCurrent: true, _count: { classes: 0 } }),
      },
      $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    await new AcademicYearsService(prisma).create('s1', { name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' });
    expect(tx.academicYear.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ isCurrent: true }) }));
  });

  it('refuses to delete the current year', async () => {
    const prisma = {
      academicYear: { findFirst: vi.fn().mockResolvedValue({ id: 'y1', isCurrent: true, _count: { classes: 0 } }) },
    } as unknown as PrismaService;
    await expect(new AcademicYearsService(prisma).remove('s1', 'y1')).rejects.toThrow('current academic year');
  });
});
