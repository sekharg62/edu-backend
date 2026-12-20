import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { chargedInMonth, FeeDuesService } from './fee-dues.service.js';
import { FeeReceiptsService } from './fee-receipts.service.js';
import { dueStatus } from './fees.common.js';

const admin: AuthUser = {
  id: 'a1',
  schoolId: 's1',
  name: 'Admin',
  mobile: '9000000001',
  email: null,
  roles: ['SCHOOL_ADMIN'],
};
const year = {
  id: 'y1',
  name: '2026-27',
  startDate: new Date('2026-04-01'),
  endDate: new Date('2027-03-31'),
};

describe('dueStatus', () => {
  it('follows the amounts, and keeps a waiver', () => {
    expect(dueStatus(1000, 0, 0)).toBe('UNPAID');
    expect(dueStatus(1000, 0, 400)).toBe('PARTIAL');
    expect(dueStatus(1000, 200, 800)).toBe('PAID');
    expect(dueStatus(1000, 0, 0, true)).toBe('WAIVED');
  });
});

describe('chargedInMonth', () => {
  it('charges monthly heads every month and selected-month heads only in their months', () => {
    expect(chargedInMonth({ schedule: 'MONTHLY', months: [] }, 7)).toBe(true);
    expect(
      chargedInMonth({ schedule: 'SELECTED_MONTHS', months: [4, 10] }, 10),
    ).toBe(true);
    expect(
      chargedInMonth({ schedule: 'SELECTED_MONTHS', months: [4, 10] }, 5),
    ).toBe(false);
    expect(chargedInMonth({ schedule: 'ONE_TIME', months: [] }, 4)).toBe(false);
  });
});

describe('FeeDuesService.generate', () => {
  const heads = [
    {
      id: 'tui',
      name: 'Tuition',
      schedule: 'MONTHLY',
      months: [],
      dueDay: 10,
      optional: false,
    },
    {
      id: 'dev',
      name: 'Development',
      schedule: 'SELECTED_MONTHS',
      months: [4],
      dueDay: 10,
      optional: false,
    },
    {
      id: 'bus',
      name: 'Transport',
      schedule: 'MONTHLY',
      months: [],
      dueDay: 10,
      optional: true,
    },
    {
      id: 'adm',
      name: 'Admission',
      schedule: 'ONE_TIME',
      months: [],
      dueDay: 10,
      optional: false,
    },
  ];
  const students = [
    {
      id: 'old',
      admissionDate: new Date('2024-04-05'),
      class: { gradeId: 'g5' },
    },
    {
      id: 'new',
      admissionDate: new Date('2026-04-03'),
      class: { gradeId: 'g5' },
    },
  ];
  function setup(
    existing: { studentId: string; feeHeadId: string; period: string }[] = [],
  ) {
    const createMany = vi.fn(({ data }: { data: unknown[] }) =>
      Promise.resolve({ count: data.length }),
    );
    const prisma = {
      academicYear: { findFirst: vi.fn().mockResolvedValue(year) },
      feeHead: { findMany: vi.fn().mockResolvedValue(heads) },
      student: { findMany: vi.fn().mockResolvedValue(students) },
      feeStructure: {
        findMany: vi.fn().mockResolvedValue([
          { gradeId: 'g5', feeHeadId: 'tui', amountPaise: 180000 },
          { gradeId: 'g5', feeHeadId: 'dev', amountPaise: 300000 },
          { gradeId: 'g5', feeHeadId: 'adm', amountPaise: 500000 },
          { gradeId: 'g5', feeHeadId: 'bus', amountPaise: 90000 },
        ]),
      },
      studentFeeHead: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { studentId: 'old', feeHeadId: 'bus', amountPaise: null },
          ]),
      },
      feeDue: { findMany: vi.fn().mockResolvedValue(existing), createMany },
    } as unknown as PrismaService;
    return { service: new FeeDuesService(prisma), createMany };
  }

  it('charges the right heads: monthly + April-only, optional only if assigned, one-time only for new students', async () => {
    const { service, createMany } = setup();
    const res = await service.generate('s1', { month: '2026-04' });
    const rows = createMany.mock.calls[0][0].data as {
      studentId: string;
      feeHeadId: string;
      period: string;
      title: string;
    }[];
    const keys = rows.map((r) => `${r.studentId}:${r.feeHeadId}`).sort();
    expect(keys).toEqual([
      'new:adm',
      'new:dev',
      'new:tui',
      'old:bus',
      'old:dev',
      'old:tui',
    ]);
    expect(rows.find((r) => r.feeHeadId === 'adm')!.period).toBe('ONCE');
    expect(rows.find((r) => r.feeHeadId === 'tui')!.title).toBe(
      'Tuition · Apr 2026',
    );
    expect(res).toMatchObject({ students: 2, dues: 6, skipped: 0 });
  });

  it('skips dues that already exist, so a second run adds nothing twice', async () => {
    const { service } = setup([
      { studentId: 'old', feeHeadId: 'tui', period: '2026-04' },
    ]);
    const res = await service.generate('s1', {
      month: '2026-04',
      preview: true,
    });
    expect(res).toMatchObject({ preview: true, dues: 5, skipped: 1 });
  });

  it('only charges April-only heads in April', async () => {
    const { service, createMany } = setup();
    await service.generate('s1', { month: '2026-05' });
    const heads = (
      createMany.mock.calls[0][0].data as { feeHeadId: string }[]
    ).map((r) => r.feeHeadId);
    expect(heads).not.toContain('dev');
  });

  it('refuses a month outside the academic year', async () => {
    const { service } = setup();
    await expect(
      service.generate('s1', { month: '2027-06' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('FeeReceiptsService.create', () => {
  const due = {
    id: 'd1',
    title: 'Tuition · Apr 2026',
    amountPaise: 180000,
    discountPaise: 0,
    paidPaise: 100000,
    status: 'PARTIAL',
  };
  function setup(opts: { existingKey?: { studentId: string } } = {}) {
    const tx = {
      student: { count: vi.fn().mockResolvedValue(1) },
      $queryRaw: vi.fn().mockResolvedValue([{ last_no: 7 }]),
      feeDue: { findMany: vi.fn().mockResolvedValue([due]), update: vi.fn() },
      feeReceipt: { create: vi.fn().mockResolvedValue({ id: 'r1' }) },
      feeReceiptLine: { createMany: vi.fn() },
    };
    const receiptRow = {
      id: 'r1',
      receiptNo: '2026-27/00007',
      paidOn: new Date('2026-12-21'),
      mode: 'CASH',
      reference: null,
      note: null,
      totalPaise: 80000,
      createdAt: new Date(),
      cancelledAt: null,
      cancelReason: null,
      cancelledBy: null,
      collectedBy: { name: 'Admin' },
      student: {
        name: 'Riya',
        admissionNo: 'A1',
        rollNo: 1,
        class: { section: 'A', grade: { name: '5' } },
      },
      lines: [
        {
          amountPaise: 80000,
          due: { title: due.title, dueDate: new Date('2026-04-10') },
        },
      ],
      studentId: opts.existingKey?.studentId ?? 'st1',
    };
    const prisma = {
      academicYear: { findFirst: vi.fn().mockResolvedValue(year) },
      feeReceipt: {
        findUnique: vi
          .fn()
          .mockResolvedValue(opts.existingKey ? receiptRow : null),
        findFirst: vi.fn().mockResolvedValue(receiptRow),
      },
      $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    return { service: new FeeReceiptsService(prisma), tx };
  }
  const body = (amountPaise: number) => ({
    studentId: 'st1',
    mode: 'CASH' as const,
    paidOn: '2026-01-01',
    idempotencyKey: '7d1e3c1a-1111-4111-8111-111111111111',
    lines: [{ dueId: 'd1', amountPaise }],
  });

  it('pays part of a due, numbers the receipt, and updates the due', async () => {
    const { service, tx } = setup();
    const r = await service.create(admin, body(80000));
    expect(tx.feeReceipt.create.mock.calls[0][0].data).toMatchObject({
      receiptNo: '2026-27/00007',
      totalPaise: 80000,
      collectedById: 'a1',
    });
    expect(tx.feeDue.update).toHaveBeenCalledWith({
      where: { id: 'd1' },
      data: { paidPaise: 180000, status: 'PAID' },
    });
    expect(r.receiptNo).toBe('2026-27/00007');
  });

  it('refuses more than is owed', async () => {
    const { service } = setup();
    await expect(service.create(admin, body(90000))).rejects.toThrow(
      'only ₹800 is due',
    );
  });

  it('returns the first receipt for a repeated key instead of charging twice', async () => {
    const { service, tx } = setup({ existingKey: { studentId: 'st1' } });
    const r = await service.create(admin, body(80000));
    expect(r.id).toBe('r1');
    expect(tx.feeReceipt.create).not.toHaveBeenCalled();
  });

  it('rejects a reused key for a different student', async () => {
    const { service } = setup({ existingKey: { studentId: 'someone-else' } });
    await expect(service.create(admin, body(80000))).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('needs a reference for non-cash payments', async () => {
    const { service } = setup();
    await expect(
      service.create(admin, { ...body(80000), mode: 'UPI' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
