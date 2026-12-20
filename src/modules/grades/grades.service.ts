import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { withFriendlyErrors } from '../../common/prisma-errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { CreateGradeDto, GradeDto, ReorderGradesDto, UpdateGradeDto } from './dto/grade.dto.js';

const DUPLICATE = 'A class with this name already exists';
const IN_USE = 'This class has sections. Delete its sections first.';

@Injectable()
export class GradesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(schoolId: string): Promise<GradeDto[]> {
    const grades = await this.prisma.grade.findMany({
      where: { schoolId },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { classes: true } } },
    });
    return grades.map(({ _count, id, name, displayOrder }) => ({ id, name, displayOrder, classCount: _count.classes }));
  }

  async findOne(schoolId: string, id: string): Promise<GradeDto> {
    const g = await this.prisma.grade.findFirst({ where: { id, schoolId }, include: { _count: { select: { classes: true } } } });
    if (!g) throw new NotFoundException('Class not found');
    return { id: g.id, name: g.name, displayOrder: g.displayOrder, classCount: g._count.classes };
  }

  async create(schoolId: string, dto: CreateGradeDto): Promise<GradeDto> {
    const displayOrder =
      dto.displayOrder ??
      ((await this.prisma.grade.aggregate({ where: { schoolId }, _max: { displayOrder: true } }))._max.displayOrder ?? 0) + 1;
    const g = await withFriendlyErrors(
      () => this.prisma.grade.create({ data: { schoolId, name: dto.name, displayOrder } }),
      { unique: DUPLICATE },
    );
    return { id: g.id, name: g.name, displayOrder: g.displayOrder, classCount: 0 };
  }

  async update(schoolId: string, id: string, dto: UpdateGradeDto): Promise<GradeDto> {
    await this.findOne(schoolId, id);
    await withFriendlyErrors(
      () => this.prisma.grade.update({ where: { id }, data: { name: dto.name, displayOrder: dto.displayOrder } }),
      { unique: DUPLICATE },
    );
    return this.findOne(schoolId, id);
  }

  /** Sets displayOrder 1..n in the order given. Must list every grade of the school. */
  async reorder(schoolId: string, dto: ReorderGradesDto): Promise<GradeDto[]> {
    const existing = await this.prisma.grade.findMany({ where: { schoolId }, select: { id: true } });
    const known = new Set(existing.map((g) => g.id));
    if (dto.ids.length !== known.size || dto.ids.some((id) => !known.has(id))) {
      throw new BadRequestException('Send every class id of your school exactly once');
    }
    await this.prisma.$transaction(
      dto.ids.map((id, i) => this.prisma.grade.update({ where: { id }, data: { displayOrder: i + 1 } })),
    );
    return this.findAll(schoolId);
  }

  async remove(schoolId: string, id: string): Promise<void> {
    await this.findOne(schoolId, id);
    await withFriendlyErrors(() => this.prisma.grade.delete({ where: { id } }), { inUse: IN_USE });
  }
}
