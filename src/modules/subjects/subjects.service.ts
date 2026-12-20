import { Injectable, NotFoundException } from '@nestjs/common';
import { withFriendlyErrors } from '../../common/prisma-errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { CreateSubjectDto, SubjectDto, UpdateSubjectDto } from './dto/subject.dto.js';

const DUPLICATE = 'A subject with this name already exists';
const IN_USE = 'This subject is taught in some sections or has marks. Remove it from those first.';

@Injectable()
export class SubjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(schoolId: string): Promise<SubjectDto[]> {
    const rows = await this.prisma.subject.findMany({
      where: { schoolId },
      orderBy: { name: 'asc' },
      include: { _count: { select: { classes: true } } },
    });
    return rows.map(({ id, name, code, _count }) => ({ id, name, code, classCount: _count.classes }));
  }

  async findOne(schoolId: string, id: string): Promise<SubjectDto> {
    const s = await this.prisma.subject.findFirst({ where: { id, schoolId }, include: { _count: { select: { classes: true } } } });
    if (!s) throw new NotFoundException('Subject not found');
    return { id: s.id, name: s.name, code: s.code, classCount: s._count.classes };
  }

  async create(schoolId: string, dto: CreateSubjectDto): Promise<SubjectDto> {
    const s = await withFriendlyErrors(
      () => this.prisma.subject.create({ data: { schoolId, name: dto.name, code: dto.code?.toUpperCase() ?? null } }),
      { unique: DUPLICATE },
    );
    return { id: s.id, name: s.name, code: s.code, classCount: 0 };
  }

  async update(schoolId: string, id: string, dto: UpdateSubjectDto): Promise<SubjectDto> {
    await this.findOne(schoolId, id);
    await withFriendlyErrors(
      () =>
        this.prisma.subject.update({
          where: { id },
          data: { name: dto.name, code: dto.code === undefined ? undefined : (dto.code?.toUpperCase() ?? null) },
        }),
      { unique: DUPLICATE },
    );
    return this.findOne(schoolId, id);
  }

  async remove(schoolId: string, id: string): Promise<void> {
    await this.findOne(schoolId, id);
    await withFriendlyErrors(() => this.prisma.subject.delete({ where: { id } }), { inUse: IN_USE });
  }
}
