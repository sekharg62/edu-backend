import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { withFriendlyErrors } from '../../common/prisma-errors.js';
import { FeeSchedule } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  CreateFeeHeadDto,
  FeeHeadDto,
  FeeStructureDto,
  SaveStructureDto,
  StudentFeeSettingDto,
  UpdateFeeHeadDto,
} from './dto/fees.dto.js';
import { currentYear, yearOrCurrent } from './fees.common.js';

const DUPLICATE_HEAD = 'A fee head with this name or code already exists';
const HEAD_IN_USE =
  'This fee head already has dues. Deactivate it instead of deleting.';

const HEAD_SELECT = {
  id: true,
  name: true,
  code: true,
  schedule: true,
  months: true,
  dueDay: true,
  optional: true,
  active: true,
  _count: { select: { dues: true } },
} as const;

type HeadRow = { _count: { dues: number } } & Omit<FeeHeadDto, 'inUse'>;
const toHead = ({ _count, ...h }: HeadRow): FeeHeadDto => ({
  ...h,
  inUse: _count.dues > 0,
});

/** Months only matter for SELECTED_MONTHS; keep them sorted, and empty otherwise. */
function normaliseMonths(schedule: FeeSchedule, months: number[] | undefined) {
  if (schedule !== FeeSchedule.SELECTED_MONTHS) return [];
  if (!months?.length)
    throw new BadRequestException('Pick at least one month for this fee');
  return [...months].sort((a, b) => a - b);
}

@Injectable()
export class FeeSetupService {
  constructor(private readonly prisma: PrismaService) {}

  // ───────────── Fee heads ─────────────

  async heads(schoolId: string): Promise<FeeHeadDto[]> {
    const rows = await this.prisma.feeHead.findMany({
      where: { schoolId },
      select: HEAD_SELECT,
      orderBy: [{ active: 'desc' }, { optional: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toHead);
  }

  async createHead(
    schoolId: string,
    dto: CreateFeeHeadDto,
  ): Promise<FeeHeadDto> {
    const row = await withFriendlyErrors(
      () =>
        this.prisma.feeHead.create({
          data: {
            schoolId,
            name: dto.name,
            code: dto.code,
            schedule: dto.schedule,
            months: normaliseMonths(dto.schedule, dto.months),
            dueDay: dto.dueDay ?? 10,
            optional: dto.optional ?? false,
          },
          select: HEAD_SELECT,
        }),
      { unique: DUPLICATE_HEAD },
    );
    return toHead(row);
  }

  async updateHead(
    schoolId: string,
    id: string,
    dto: UpdateFeeHeadDto,
  ): Promise<FeeHeadDto> {
    const head = await this.prisma.feeHead.findFirst({
      where: { id, schoolId },
      select: { schedule: true, months: true },
    });
    if (!head) throw new NotFoundException('Fee head not found');
    const schedule = dto.schedule ?? head.schedule;
    const months =
      dto.schedule !== undefined || dto.months !== undefined
        ? normaliseMonths(schedule, dto.months ?? head.months)
        : undefined;
    const row = await withFriendlyErrors(
      () =>
        this.prisma.feeHead.update({
          where: { id },
          data: {
            name: dto.name,
            code: dto.code,
            schedule: dto.schedule,
            months,
            dueDay: dto.dueDay,
            optional: dto.optional,
            active: dto.active,
          },
          select: HEAD_SELECT,
        }),
      { unique: DUPLICATE_HEAD },
    );
    return toHead(row);
  }

  async removeHead(schoolId: string, id: string): Promise<void> {
    const head = await this.prisma.feeHead.findFirst({
      where: { id, schoolId },
      select: { id: true },
    });
    if (!head) throw new NotFoundException('Fee head not found');
    await withFriendlyErrors(
      () => this.prisma.feeHead.delete({ where: { id } }),
      { inUse: HEAD_IN_USE },
    );
  }

  // ───────────── Class amounts ─────────────

  async structure(
    schoolId: string,
    academicYearId?: string,
  ): Promise<FeeStructureDto> {
    const year = await yearOrCurrent(this.prisma, schoolId, academicYearId);
    const cells = await this.prisma.feeStructure.findMany({
      where: { schoolId, academicYearId: year.id },
      select: { gradeId: true, feeHeadId: true, amountPaise: true },
    });
    return { academicYearId: year.id, cells };
  }

  /** Replaces the whole grid for a year. Dues already generated keep their amounts. */
  async saveStructure(
    schoolId: string,
    dto: SaveStructureDto,
  ): Promise<FeeStructureDto> {
    const year = await yearOrCurrent(this.prisma, schoolId, dto.academicYearId);
    const keys = new Set<string>();
    for (const c of dto.cells) {
      const k = `${c.gradeId}|${c.feeHeadId}`;
      if (keys.has(k))
        throw new BadRequestException('A class and fee head appear twice');
      keys.add(k);
    }
    const gradeIds = [...new Set(dto.cells.map((c) => c.gradeId))];
    const headIds = [...new Set(dto.cells.map((c) => c.feeHeadId))];
    const [grades, heads] = await Promise.all([
      this.prisma.grade.count({ where: { schoolId, id: { in: gradeIds } } }),
      this.prisma.feeHead.count({ where: { schoolId, id: { in: headIds } } }),
    ]);
    if (grades !== gradeIds.length)
      throw new BadRequestException('Choose classes from your school');
    if (heads !== headIds.length)
      throw new BadRequestException('Choose fee heads from your school');

    await this.prisma.$transaction([
      this.prisma.feeStructure.deleteMany({
        where: { schoolId, academicYearId: year.id },
      }),
      this.prisma.feeStructure.createMany({
        data: dto.cells.map((c) => ({
          gradeId: c.gradeId,
          feeHeadId: c.feeHeadId,
          amountPaise: c.amountPaise,
          schoolId,
          academicYearId: year.id,
        })),
      }),
    ]);
    return this.structure(schoolId, year.id);
  }

  // ───────────── Per-student settings (current year) ─────────────

  async studentSettings(
    schoolId: string,
    studentId: string,
  ): Promise<StudentFeeSettingDto[]> {
    await this.assertStudent(schoolId, studentId);
    const year = await currentYear(this.prisma, schoolId);
    return this.prisma.studentFeeHead.findMany({
      where: { schoolId, academicYearId: year.id, studentId },
      select: { feeHeadId: true, amountPaise: true, note: true },
    });
  }

  async saveStudentSettings(
    schoolId: string,
    studentId: string,
    items: StudentFeeSettingDto[],
  ): Promise<StudentFeeSettingDto[]> {
    await this.assertStudent(schoolId, studentId);
    const year = await currentYear(this.prisma, schoolId);
    const headIds = items.map((i) => i.feeHeadId);
    if (new Set(headIds).size !== headIds.length)
      throw new BadRequestException('A fee head appears twice');
    if (
      (await this.prisma.feeHead.count({
        where: { schoolId, id: { in: headIds } },
      })) !== headIds.length
    ) {
      throw new BadRequestException('Choose fee heads from your school');
    }
    await this.prisma.$transaction([
      this.prisma.studentFeeHead.deleteMany({
        where: { schoolId, academicYearId: year.id, studentId },
      }),
      this.prisma.studentFeeHead.createMany({
        data: items.map((i) => ({
          schoolId,
          academicYearId: year.id,
          studentId,
          feeHeadId: i.feeHeadId,
          amountPaise: i.amountPaise,
          note: i.note ?? null,
        })),
      }),
    ]);
    return this.studentSettings(schoolId, studentId);
  }

  private async assertStudent(schoolId: string, studentId: string) {
    if (
      !(await this.prisma.student.count({ where: { id: studentId, schoolId } }))
    )
      throw new NotFoundException('Student not found');
  }
}
