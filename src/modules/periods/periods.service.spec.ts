import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { PeriodsService } from './periods.service.js';

const t = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00.000Z`);
const existing = [
  { id: 'p1', name: 'Period 1', startTime: t('08:00'), endTime: t('08:40'), displayOrder: 1, isBreak: false },
  { id: 'p2', name: 'Lunch', startTime: t('11:00'), endTime: t('11:30'), displayOrder: 2, isBreak: true },
];

function setup() {
  const period = {
    findMany: vi.fn().mockResolvedValue(existing),
    create: vi.fn(),
  };
  return { service: new PeriodsService({ period } as unknown as PrismaService), period };
}

describe('PeriodsService.create', () => {
  it('rejects a period that ends before it starts', async () => {
    const { service, period } = setup();
    await expect(service.create('s1', { name: 'X', startTime: '09:00', endTime: '08:30' })).rejects.toThrow(
      BadRequestException,
    );
    expect(period.create).not.toHaveBeenCalled();
  });

  it('rejects a period that overlaps another and names it', async () => {
    const { service } = setup();
    await expect(service.create('s1', { name: 'X', startTime: '08:30', endTime: '09:10' })).rejects.toThrow(
      'Overlaps with Period 1 (08:00–08:40)',
    );
  });

  it('allows a period that starts exactly when another ends', async () => {
    const { service, period } = setup();
    period.create.mockResolvedValue({});
    // resequence() reads periods again and runs a transaction; stop right after create.
    period.findMany.mockResolvedValueOnce(existing).mockRejectedValueOnce(new Error('stop'));
    await expect(service.create('s1', { name: 'Period 2', startTime: '08:40', endTime: '09:20' })).rejects.toThrow('stop');
    expect(period.create).toHaveBeenCalled();
  });
});
