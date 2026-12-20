import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { withFriendlyErrors } from '../../common/prisma-errors.js';
import { assertTeacher, PERSON_SELECT } from '../../common/school-refs.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  AddClassSubjectDto,
  ClassDetailDto,
  ClassDto,
  ClassSubjectDto,
  CopySubjectsDto,
  CreateClassDto,
  ListClassesQueryDto,
  UpdateClassDto,
} from './dto/class.dto.js';

const DUPLICATE_SECTION = 'This section already exists for this class in this year';
const CLASS_IN_USE = 'This section has students or attendance. Move or remove them first.';
const DUPLICATE_SUBJECT = 'This subject is already added to the section';

const CLASS_INCLUDE = {
  grade: { select: { id: true, name: true, displayOrder: true } },
  classTeacher: { select: PERSON_SELECT },
  _count: { select: { students: true, subjects: true } },
} satisfies Prisma.ClassInclude;

const SUBJECT_INCLUDE = {
  subject: { select: { id: true, name: true, code: true } },
  teacher: { select: PERSON_SELECT },
} satisfies Prisma.ClassSubjectInclude;

type ClassRow = Prisma.ClassGetPayload<{ include: typeof CLASS_INCLUDE }>;

function toClassDto({ _count, grade, classTeacher, id, academicYearId, section, room }: ClassRow): ClassDto {
  return {
    id,
    name: `${grade.name}-${section}`,
    academicYearId,
    section,
    room,
    grade,
    classTeacher,
    studentCount: _count.students,
    subjectCount: _count.subjects,
  };
}

@Injectable()
export class ClassesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(schoolId: string, userId: string, q: ListClassesQueryDto): Promise<ClassDto[]> {
    const academicYearId = q.academicYearId ?? (await this.currentYearId(schoolId));
    if (!academicYearId) return [];
    const rows = await this.prisma.class.findMany({
      where: {
        schoolId,
        academicYearId,
        ...(q.gradeId && { gradeId: q.gradeId }),
        ...(q.mine && { OR: [{ classTeacherId: userId }, { subjects: { some: { teacherId: userId } } }] }),
      },
      include: CLASS_INCLUDE,
      orderBy: [{ grade: { displayOrder: 'asc' } }, { section: 'asc' }],
    });
    return rows.map(toClassDto);
  }

  async findOne(schoolId: string, id: string): Promise<ClassDetailDto> {
    const row = await this.prisma.class.findFirst({
      where: { id, schoolId },
      include: { ...CLASS_INCLUDE, subjects: { include: SUBJECT_INCLUDE, orderBy: { subject: { name: 'asc' } } } },
    });
    if (!row) throw new NotFoundException('Section not found');
    return Object.assign(toClassDto(row), { subjects: row.subjects.map(toSubjectDto) });
  }

  async create(schoolId: string, dto: CreateClassDto): Promise<ClassDetailDto> {
    const academicYearId = dto.academicYearId ?? (await this.currentYearId(schoolId));
    if (!academicYearId) throw new BadRequestException('Create an academic year first');
    await this.assertYearAndGrade(schoolId, academicYearId, dto.gradeId);
    await assertTeacher(this.prisma, schoolId, dto.classTeacherId);
    const row = await withFriendlyErrors(
      () =>
        this.prisma.class.create({
          data: {
            schoolId,
            academicYearId,
            gradeId: dto.gradeId,
            section: dto.section ?? 'A',
            classTeacherId: dto.classTeacherId ?? null,
            room: dto.room ?? null,
          },
        }),
      { unique: DUPLICATE_SECTION },
    );
    return this.findOne(schoolId, row.id);
  }

  async update(schoolId: string, id: string, dto: UpdateClassDto): Promise<ClassDetailDto> {
    await this.findOne(schoolId, id);
    await assertTeacher(this.prisma, schoolId, dto.classTeacherId);
    await withFriendlyErrors(
      () =>
        this.prisma.class.update({
          where: { id },
          data: { section: dto.section, classTeacherId: dto.classTeacherId, room: dto.room },
        }),
      { unique: DUPLICATE_SECTION },
    );
    return this.findOne(schoolId, id);
  }

  /** Deletes a section with no students. Its subjects and timetable go with it. */
  async remove(schoolId: string, id: string): Promise<void> {
    await this.findOne(schoolId, id);
    await withFriendlyErrors(() => this.prisma.class.delete({ where: { id } }), { inUse: CLASS_IN_USE });
  }

  // ── Subjects of a section ───────────────────────────────

  async addSubject(schoolId: string, classId: string, dto: AddClassSubjectDto): Promise<ClassSubjectDto> {
    await this.findOne(schoolId, classId);
    const subject = await this.prisma.subject.count({ where: { id: dto.subjectId, schoolId } });
    if (!subject) throw new BadRequestException('Choose a subject from your school');
    await assertTeacher(this.prisma, schoolId, dto.teacherId);
    const row = await withFriendlyErrors(
      () =>
        this.prisma.classSubject.create({
          data: { schoolId, classId, subjectId: dto.subjectId, teacherId: dto.teacherId ?? null },
          include: SUBJECT_INCLUDE,
        }),
      { unique: DUPLICATE_SUBJECT },
    );
    return toSubjectDto(row);
  }

  async setSubjectTeacher(schoolId: string, classId: string, id: string, teacherId: string | null): Promise<ClassSubjectDto> {
    await assertTeacher(this.prisma, schoolId, teacherId);
    const cs = await this.findClassSubject(schoolId, classId, id);
    const row = await withFriendlyErrors(
      () =>
        this.prisma.$transaction(async (tx) => {
          // Keep this subject's timetable slots in step with its teacher.
          await tx.timetableEntry.updateMany({ where: { schoolId, classId, subjectId: cs.subjectId }, data: { teacherId } });
          return tx.classSubject.update({ where: { id }, data: { teacherId }, include: SUBJECT_INCLUDE });
        }),
      { unique: 'This teacher already teaches another section in one of this subject’s timetable periods' },
    );
    return toSubjectDto(row);
  }

  /** Removes a subject from the section, and its timetable slots in that section. */
  async removeSubject(schoolId: string, classId: string, id: string): Promise<void> {
    const cs = await this.findClassSubject(schoolId, classId, id);
    await this.prisma.$transaction([
      this.prisma.timetableEntry.deleteMany({ where: { schoolId, classId, subjectId: cs.subjectId } }),
      this.prisma.classSubject.delete({ where: { id } }),
    ]);
  }

  /** Copies subjects (and optionally teachers) from another section; subjects already present are skipped. */
  async copySubjects(schoolId: string, classId: string, dto: CopySubjectsDto): Promise<ClassDetailDto> {
    if (dto.fromClassId === classId) throw new BadRequestException('Choose a different section to copy from');
    await this.findOne(schoolId, classId);
    const from = await this.findOne(schoolId, dto.fromClassId);
    await this.prisma.classSubject.createMany({
      data: from.subjects.map((s) => ({
        schoolId,
        classId,
        subjectId: s.subject.id,
        teacherId: dto.withTeachers ? (s.teacher?.id ?? null) : null,
      })),
      skipDuplicates: true,
    });
    return this.findOne(schoolId, classId);
  }

  // ── helpers ──────────────────────────────────────────────

  private async currentYearId(schoolId: string) {
    const y = await this.prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true }, select: { id: true } });
    return y?.id;
  }

  private async assertYearAndGrade(schoolId: string, academicYearId: string, gradeId: string) {
    const [year, grade] = await Promise.all([
      this.prisma.academicYear.count({ where: { id: academicYearId, schoolId } }),
      this.prisma.grade.count({ where: { id: gradeId, schoolId } }),
    ]);
    if (!year) throw new BadRequestException('Choose an academic year from your school');
    if (!grade) throw new BadRequestException('Choose a class from your school');
  }

  private async findClassSubject(schoolId: string, classId: string, id: string) {
    const cs = await this.prisma.classSubject.findFirst({ where: { id, classId, schoolId } });
    if (!cs) throw new NotFoundException('Subject not found in this section');
    return cs;
  }
}

function toSubjectDto(row: Prisma.ClassSubjectGetPayload<{ include: typeof SUBJECT_INCLUDE }>): ClassSubjectDto {
  return { id: row.id, subject: row.subject, teacher: row.teacher };
}
