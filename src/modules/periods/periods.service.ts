import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { fromTimeOfDay, toTimeOfDay } from '../../common/dates.js';
import { withFriendlyErrors } from '../../common/prisma-errors.js';
import type { Period } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { CreatePeriodDto, PeriodDto, UpdatePeriodDto } from './dto/period.dto.js';

const DUPLICATE = 'A period with this name already exists';

export function toPeriodDto(p: Period): PeriodDto {
  return {
    id: p.id,
    name: p.name,
    startTime: fromTimeOfDay(p.startTime),
    endTime: fromTimeOfDay(p.endTime),
    displayOrder: p.displayOrder,
    isBreak: p.isBreak,
  };
}

/** The school's bell timings, kept in time order. */
@Injectable()
export class PeriodsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(schoolId: string): Promise<PeriodDto[]> {
    const rows = await this.prisma.period.findMany({ where: { schoolId }, orderBy: [{ startTime: 'asc' }] });
    return rows.map(toPeriodDto);
  }

  async findOne(schoolId: string, id: string): Promise<PeriodDto> {
    const p = await this.prisma.period.findFirst({ where: { id, schoolId } });
    if (!p) throw new NotFoundException('Period not found');
    return toPeriodDto(p);
  }

  async create(schoolId: string, dto: CreatePeriodDto): Promise<PeriodDto> {
    await this.assertNoOverlap(schoolId, dto.startTime, dto.endTime);
    await withFriendlyErrors(
      () =>
        this.prisma.period.create({
          data: {
            schoolId,
            name: dto.name,
            startTime: toTimeOfDay(dto.startTime),
            endTime: toTimeOfDay(dto.endTime),
            isBreak: dto.isBreak ?? false,
            displayOrder: 0,
          },
        }),
      { unique: DUPLICATE },
    );
    return this.resequence(schoolId, dto.name);
  }

  async update(schoolId: string, id: string, dto: UpdatePeriodDto): Promise<PeriodDto> {
    const current = await this.findOne(schoolId, id);
    const start = dto.startTime ?? current.startTime;
    const end = dto.endTime ?? current.endTime;
    await this.assertNoOverlap(schoolId, start, end, id);
    await withFriendlyErrors(
      () =>
        this.prisma.$transaction(async (tx) => {
          await tx.period.update({
            where: { id },
            data: {
              name: dto.name,
              startTime: dto.startTime ? toTimeOfDay(dto.startTime) : undefined,
              endTime: dto.endTime ? toTimeOfDay(dto.endTime) : undefined,
              isBreak: dto.isBreak,
            },
          });
          // A period that becomes a break can't keep subjects.
          if (dto.isBreak) await tx.timetableEntry.deleteMany({ where: { schoolId, periodId: id } });
        }),
      { unique: DUPLICATE },
    );
    return this.resequence(schoolId, undefined, id);
  }

  /** Deletes the period and its timetable slots. */
  async remove(schoolId: string, id: string): Promise<void> {
    await this.findOne(schoolId, id);
    await this.prisma.period.delete({ where: { id } });
    await this.resequence(schoolId);
  }

  private async assertNoOverlap(schoolId: string, start: string, end: string, exceptId?: string) {
    if (end <= start) throw new BadRequestException('End time must be after start time');
    const others = (await this.findAll(schoolId)).filter((p) => p.id !== exceptId);
    const clash = others.find((p) => start < p.endTime && p.startTime < end);
    if (clash) {
      throw new BadRequestException(`Overlaps with ${clash.name} (${clash.startTime}–${clash.endTime})`);
    }
  }

  /** displayOrder always follows start time: 1, 2, 3 … */
  private async resequence(schoolId: string, name?: string, id?: string): Promise<PeriodDto> {
    const all = await this.prisma.period.findMany({ where: { schoolId }, orderBy: { startTime: 'asc' } });
    await this.prisma.$transaction(
      all.map((p, i) => this.prisma.period.update({ where: { id: p.id }, data: { displayOrder: i + 1 } })),
    );
    const index = all.findIndex((p) => (id ? p.id === id : p.name === name));
    if (index < 0) throw new NotFoundException('Period not found');
    return Object.assign(toPeriodDto(all[index]), { displayOrder: index + 1 });
  }
}
