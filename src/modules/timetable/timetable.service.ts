import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isUniqueViolation } from '../../common/prisma-errors.js';
import { PERSON_SELECT } from '../../common/school-refs.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Weekday } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { SetSlotDto, TimetableEntryDto } from './dto/timetable.dto.js';

const ENTRY_INCLUDE = {
  class: { select: { id: true, section: true, grade: { select: { name: true } } } },
  subject: { select: { id: true, name: true, code: true } },
  teacher: { select: PERSON_SELECT },
} satisfies Prisma.TimetableEntryInclude;

type EntryRow = Prisma.TimetableEntryGetPayload<{ include: typeof ENTRY_INCLUDE }>;

const toDto = (e: EntryRow): TimetableEntryDto => ({
  id: e.id,
  day: e.day,
  periodId: e.periodId,
  class: { id: e.class.id, name: `${e.class.grade.name}-${e.class.section}` },
  subject: e.subject,
  teacher: e.teacher,
  room: e.room,
});

@Injectable()
export class TimetableService {
  constructor(private readonly prisma: PrismaService) {}

  async forClass(schoolId: string, classId: string): Promise<TimetableEntryDto[]> {
    const ok = await this.prisma.class.count({ where: { id: classId, schoolId } });
    if (!ok) throw new NotFoundException('Section not found');
    const rows = await this.prisma.timetableEntry.findMany({ where: { schoolId, classId }, include: ENTRY_INCLUDE });
    return rows.map(toDto);
  }

  /** A teacher's week in the current academic year. */
  async forTeacher(schoolId: string, teacherId: string): Promise<TimetableEntryDto[]> {
    const year = await this.prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true }, select: { id: true } });
    if (!year) return [];
    const rows = await this.prisma.timetableEntry.findMany({
      where: { schoolId, teacherId, academicYearId: year.id },
      include: ENTRY_INCLUDE,
    });
    return rows.map(toDto);
  }

  /** Every section's week in the current academic year (for the whole-school overview). */
  async forSchool(schoolId: string): Promise<TimetableEntryDto[]> {
    const year = await this.prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true }, select: { id: true } });
    if (!year) return [];
    const rows = await this.prisma.timetableEntry.findMany({
      where: { schoolId, academicYearId: year.id },
      include: ENTRY_INCLUDE,
    });
    return rows.map(toDto);
  }

  /** Puts a subject in a class's slot (replacing what was there). The subject's assigned teacher is used. */
  async setSlot(schoolId: string, dto: SetSlotDto): Promise<TimetableEntryDto> {
    const cls = await this.prisma.class.findFirst({ where: { id: dto.classId, schoolId }, select: { academicYearId: true } });
    if (!cls) throw new NotFoundException('Section not found');
    const period = await this.prisma.period.findFirst({ where: { id: dto.periodId, schoolId } });
    if (!period) throw new BadRequestException('Choose a period from your school');
    if (period.isBreak) throw new BadRequestException(`${period.name} is a break and can’t have a subject`);
    const cs = await this.prisma.classSubject.findFirst({ where: { schoolId, classId: dto.classId, subjectId: dto.subjectId } });
    if (!cs) throw new BadRequestException('Add this subject to the section first');

    const slot = { classId: dto.classId, day: dto.day, periodId: dto.periodId };
    try {
      const row = await this.prisma.timetableEntry.upsert({
        where: { classId_day_periodId: slot },
        create: {
          schoolId,
          academicYearId: cls.academicYearId,
          ...slot,
          subjectId: dto.subjectId,
          teacherId: cs.teacherId,
          room: dto.room ?? null,
        },
        update: { subjectId: dto.subjectId, teacherId: cs.teacherId, room: dto.room },
        include: ENTRY_INCLUDE,
      });
      return toDto(row);
    } catch (error) {
      if (isUniqueViolation(error) && cs.teacherId) {
        throw new ConflictException(await this.clashMessage(schoolId, cs.teacherId, dto.day, dto.periodId));
      }
      throw error;
    }
  }

  async clearSlot(schoolId: string, id: string): Promise<void> {
    const { count } = await this.prisma.timetableEntry.deleteMany({ where: { id, schoolId } });
    if (!count) throw new NotFoundException('Timetable slot not found');
  }

  private async clashMessage(schoolId: string, teacherId: string, day: Weekday, periodId: string) {
    const other = await this.prisma.timetableEntry.findFirst({
      where: { schoolId, teacherId, day, periodId },
      include: ENTRY_INCLUDE,
    });
    if (!other) return 'This teacher is already teaching in this period';
    const dto = toDto(other);
    return `${dto.teacher?.name ?? 'This teacher'} already teaches ${dto.class.name} in this period`;
  }
}
