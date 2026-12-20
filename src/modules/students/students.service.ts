import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { toDateOnly } from '../../common/dates.js';
import { paginationMeta } from '../../common/dto/pagination.dto.js';
import { isUniqueViolation, withFriendlyErrors } from '../../common/prisma-errors.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  CreateStudentDto,
  GuardianInputDto,
  ListStudentsQueryDto,
  StudentDto,
  StudentListDto,
  UpdateStudentDto,
} from './dto/student.dto.js';

export const DUPLICATE_ADMISSION_NO = 'Another student already has this admission number';
export const DUPLICATE_ROLL_NO = 'This roll number is already used in the section';
const IN_USE = 'This student has fee records. Mark them as Left instead of deleting.';

const STUDENT_INCLUDE = {
  class: { select: { id: true, section: true, academicYearId: true, grade: { select: { name: true } } } },
  guardians: {
    select: { id: true, relation: true, name: true, mobile: true, email: true, occupation: true, isPrimary: true },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.StudentInclude;

type StudentRow = Prisma.StudentGetPayload<{ include: typeof STUDENT_INCLUDE }>;

function toDto({ class: c, schoolId: _s, classId: _c, createdAt: _ca, updatedAt: _u, ...s }: StudentRow): StudentDto {
  return { ...s, class: { id: c.id, name: `${c.grade.name}-${c.section}`, academicYearId: c.academicYearId } };
}

/** Exactly one primary guardian: the one marked, or the first if none is. More than one is an error. */
export function normalizeGuardians(list: GuardianInputDto[]) {
  const primaries = list.filter((g) => g.isPrimary).length;
  if (primaries > 1) throw new BadRequestException('Only one guardian can be primary');
  return list.map((g, i) => ({
    relation: g.relation,
    name: g.name,
    mobile: g.mobile,
    email: g.email ?? null,
    occupation: g.occupation ?? null,
    isPrimary: primaries === 0 ? i === 0 : !!g.isPrimary,
  }));
}

@Injectable()
export class StudentsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(schoolId: string, q: ListStudentsQueryDto): Promise<StudentListDto> {
    const { page, limit, search } = q;
    const academicYearId = q.classId ? undefined : (q.academicYearId ?? (await this.currentYearId(schoolId)));
    const digits = search?.replace(/\D/g, '');
    const where: Prisma.StudentWhereInput = {
      schoolId,
      ...(q.classId && { classId: q.classId }),
      ...((academicYearId || q.gradeId) && {
        class: { ...(academicYearId && { academicYearId }), ...(q.gradeId && { gradeId: q.gradeId }) },
      }),
      ...(q.status && { status: q.status }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { admissionNo: { contains: search, mode: 'insensitive' } },
          ...(digits && digits.length >= 3 ? [{ guardians: { some: { mobile: { contains: digits } } } }] : []),
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.student.findMany({
        where,
        include: STUDENT_INCLUDE,
        orderBy: [{ class: { grade: { displayOrder: 'asc' } } }, { class: { section: 'asc' } }, { rollNo: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.student.count({ where }),
    ]);
    return { data: rows.map(toDto), meta: paginationMeta(page, limit, total) };
  }

  async findOne(schoolId: string, id: string): Promise<StudentDto> {
    const row = await this.prisma.student.findFirst({ where: { id, schoolId }, include: STUDENT_INCLUDE });
    if (!row) throw new NotFoundException('Student not found');
    return toDto(row);
  }

  async create(schoolId: string, dto: CreateStudentDto): Promise<StudentDto> {
    await this.assertClass(schoolId, dto.classId);
    const guardians = normalizeGuardians(dto.guardians);
    try {
      const row = await this.prisma.student.create({
        data: {
          schoolId,
          admissionNo: dto.admissionNo,
          name: dto.name,
          gender: dto.gender,
          dob: toDateOnly(dto.dob) ?? null,
          bloodGroup: dto.bloodGroup ?? null,
          photoUrl: dto.photoUrl ?? null,
          classId: dto.classId,
          rollNo: dto.rollNo ?? null,
          address: dto.address ?? null,
          previousSchool: dto.previousSchool ?? null,
          ...(dto.admissionDate && { admissionDate: toDateOnly(dto.admissionDate) }),
          status: dto.status,
          // schoolId comes from the student through the school-scoped link.
          guardians: { create: guardians },
        },
        include: STUDENT_INCLUDE,
      });
      return toDto(row);
    } catch (error) {
      throw await this.toConflict(error, schoolId, dto);
    }
  }

  async update(schoolId: string, id: string, dto: UpdateStudentDto): Promise<StudentDto> {
    const current = await this.findOne(schoolId, id);
    if (dto.classId) await this.assertClass(schoolId, dto.classId);
    const guardians = dto.guardians ? normalizeGuardians(dto.guardians) : undefined;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.student.update({
          where: { id },
          data: {
            admissionNo: dto.admissionNo,
            name: dto.name,
            gender: dto.gender,
            dob: toDateOnly(dto.dob),
            bloodGroup: dto.bloodGroup,
            photoUrl: dto.photoUrl,
            classId: dto.classId,
            rollNo: dto.rollNo,
            address: dto.address,
            previousSchool: dto.previousSchool,
            admissionDate: dto.admissionDate === null ? undefined : toDateOnly(dto.admissionDate),
            status: dto.status,
          },
        });
        if (guardians) {
          // Replace the whole list: guardians have no other data pointing at them.
          await tx.guardian.deleteMany({ where: { studentId: id, schoolId } });
          await tx.guardian.createMany({ data: guardians.map((g) => ({ ...g, schoolId, studentId: id })) });
        }
      });
    } catch (error) {
      throw await this.toConflict(
        error,
        schoolId,
        { admissionNo: dto.admissionNo, rollNo: dto.rollNo, classId: dto.classId ?? current.class.id },
        id,
      );
    }
    return this.findOne(schoolId, id);
  }

  /** Deletes the student with their guardians, attendance and marks. Blocked if fee records exist. */
  async remove(schoolId: string, id: string): Promise<void> {
    await this.findOne(schoolId, id);
    await withFriendlyErrors(() => this.prisma.student.delete({ where: { id } }), { inUse: IN_USE });
  }

  private async currentYearId(schoolId: string) {
    const y = await this.prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true }, select: { id: true } });
    return y?.id;
  }

  private async assertClass(schoolId: string, classId: string) {
    const ok = await this.prisma.class.count({ where: { id: classId, schoolId } });
    if (!ok) throw new BadRequestException('Choose a section from your school');
  }

  /** A duplicate admission no or roll no becomes a 409 naming the field. */
  private async toConflict(
    error: unknown,
    schoolId: string,
    dto: { admissionNo?: string; rollNo?: number | null; classId?: string },
    selfId?: string,
  ): Promise<unknown> {
    if (!isUniqueViolation(error)) return error;
    const notSelf = selfId ? { id: { not: selfId } } : {};
    if (dto.admissionNo) {
      const clash = await this.prisma.student.count({ where: { schoolId, admissionNo: dto.admissionNo, ...notSelf } });
      if (clash) return new ConflictException(DUPLICATE_ADMISSION_NO);
    }
    if (dto.rollNo && dto.classId) return new ConflictException(DUPLICATE_ROLL_NO);
    return new ConflictException('Student already exists');
  }
}
