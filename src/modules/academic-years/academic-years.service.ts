import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { toDateOnly } from '../../common/dates.js';
import { withFriendlyErrors } from '../../common/prisma-errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AcademicYearDto, CreateAcademicYearDto, UpdateAcademicYearDto } from './dto/academic-year.dto.js';

const DUPLICATE = 'An academic year with this name already exists';
const IN_USE = 'This year still has classes, exams or fees. Delete those first.';

@Injectable()
export class AcademicYearsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(schoolId: string): Promise<AcademicYearDto[]> {
    const years = await this.prisma.academicYear.findMany({
      where: { schoolId },
      orderBy: { startDate: 'desc' },
      include: { _count: { select: { classes: true } } },
    });
    return years.map(({ _count, ...y }) => ({ ...y, classCount: _count.classes }));
  }

  async findOne(schoolId: string, id: string): Promise<AcademicYearDto> {
    const year = await this.prisma.academicYear.findFirst({
      where: { id, schoolId },
      include: { _count: { select: { classes: true } } },
    });
    if (!year) throw new NotFoundException('Academic year not found');
    const { _count, ...rest } = year;
    return { ...rest, classCount: _count.classes };
  }

  /** The year marked current, or 404 if the school hasn't set one up. */
  async findCurrent(schoolId: string): Promise<AcademicYearDto> {
    const year = await this.prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true } });
    if (!year) throw new NotFoundException('No current academic year. Create one in Academic setup.');
    return this.findOne(schoolId, year.id);
  }

  async create(schoolId: string, dto: CreateAcademicYearDto): Promise<AcademicYearDto> {
    assertRange(dto.startDate, dto.endDate);
    const hasAny = (await this.prisma.academicYear.count({ where: { schoolId } })) > 0;
    const makeCurrent = dto.isCurrent || !hasAny;
    const year = await withFriendlyErrors(
      () =>
        this.prisma.$transaction(async (tx) => {
          if (makeCurrent) await tx.academicYear.updateMany({ where: { schoolId }, data: { isCurrent: false } });
          return tx.academicYear.create({
            data: {
              schoolId,
              name: dto.name,
              startDate: toDateOnly(dto.startDate),
              endDate: toDateOnly(dto.endDate),
              isCurrent: makeCurrent,
            },
          });
        }),
      { unique: DUPLICATE },
    );
    return this.findOne(schoolId, year.id);
  }

  async update(schoolId: string, id: string, dto: UpdateAcademicYearDto): Promise<AcademicYearDto> {
    const year = await this.findOne(schoolId, id);
    assertRange(dto.startDate ?? iso(year.startDate), dto.endDate ?? iso(year.endDate));
    if (dto.isCurrent === false && year.isCurrent) {
      throw new BadRequestException('Make another year current instead of unsetting this one');
    }
    await withFriendlyErrors(
      () =>
        this.prisma.$transaction(async (tx) => {
          if (dto.isCurrent) await tx.academicYear.updateMany({ where: { schoolId }, data: { isCurrent: false } });
          await tx.academicYear.update({
            where: { id: year.id },
            data: {
              name: dto.name,
              startDate: toDateOnly(dto.startDate),
              endDate: toDateOnly(dto.endDate),
              isCurrent: dto.isCurrent,
            },
          });
        }),
      { unique: DUPLICATE },
    );
    return this.findOne(schoolId, id);
  }

  async remove(schoolId: string, id: string): Promise<void> {
    const year = await this.findOne(schoolId, id);
    if (year.isCurrent) throw new BadRequestException('You can’t delete the current academic year');
    await withFriendlyErrors(() => this.prisma.academicYear.delete({ where: { id: year.id } }), { inUse: IN_USE });
  }
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

function assertRange(start: string, end: string) {
  if (end <= start) throw new BadRequestException('endDate must be after startDate');
}
