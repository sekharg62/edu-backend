import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { GuardianRelation } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { GuardianInputDto } from './dto/student.dto.js';
import { DUPLICATE_ADMISSION_NO, DUPLICATE_ROLL_NO, normalizeGuardians, StudentsService } from './students.service.js';

const g = (name: string, isPrimary?: boolean): GuardianInputDto => ({
  relation: GuardianRelation.FATHER,
  name,
  mobile: '9876543210',
  isPrimary,
});

const uniqueError = () =>
  new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' });

describe('normalizeGuardians', () => {
  it('makes the first guardian primary when none is marked', () => {
    expect(normalizeGuardians([g('A'), g('B')]).map((x) => x.isPrimary)).toEqual([true, false]);
  });

  it('keeps the guardian the user marked as primary', () => {
    expect(normalizeGuardians([g('A'), g('B', true)]).map((x) => x.isPrimary)).toEqual([false, true]);
  });

  it('rejects two primary guardians', () => {
    expect(() => normalizeGuardians([g('A', true), g('B', true)])).toThrow(BadRequestException);
  });
});

describe('StudentsService.create', () => {
  const dto = {
    admissionNo: 'ADM-1',
    name: 'Riya',
    gender: 'FEMALE' as const,
    classId: 'c1',
    rollNo: 3,
    guardians: [g('Raj')],
  };

  function setup(admissionClashes: number) {
    const student = {
      create: vi.fn().mockRejectedValue(uniqueError()),
      count: vi.fn().mockResolvedValue(admissionClashes),
    };
    const prisma = { student, class: { count: vi.fn().mockResolvedValue(1) } } as unknown as PrismaService;
    return new StudentsService(prisma);
  }

  it('names the admission number when it is taken', async () => {
    await expect(setup(1).create('s1', dto)).rejects.toThrow(new ConflictException(DUPLICATE_ADMISSION_NO));
  });

  it('names the roll number when that is the clash', async () => {
    await expect(setup(0).create('s1', dto)).rejects.toThrow(new ConflictException(DUPLICATE_ROLL_NO));
  });

  it('rejects a section from another school', async () => {
    const prisma = { class: { count: vi.fn().mockResolvedValue(0) } } as unknown as PrismaService;
    await expect(new StudentsService(prisma).create('s1', dto)).rejects.toThrow(BadRequestException);
  });
});
