import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import {
  IsDateOnly,
  OptionalText,
} from '../../../common/decorators/field.decorators.js';
import { AttendanceStatus } from '../../../generated/prisma/enums.js';
import { DayStatus } from '../../calendar/calendar.logic.js';

// ───────────── Requests ─────────────

export class RegisterQueryDto {
  @ApiProperty({ format: 'uuid', description: 'Section id' })
  @IsUUID()
  classId: string;

  @ApiProperty({ example: '2026-12-20' })
  @IsDateOnly()
  date: string;
}

export class AttendanceEntryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;

  @ApiProperty({ enum: AttendanceStatus })
  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;

  @ApiPropertyOptional({ nullable: true, maxLength: 100, example: 'Fever' })
  @OptionalText(100)
  remark?: string | null;
}

export class SaveRegisterDto extends RegisterQueryDto {
  @ApiProperty({
    type: [AttendanceEntryDto],
    description: 'Every student in the register, once',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AttendanceEntryDto)
  entries: AttendanceEntryDto[];
}

export class DayQueryDto {
  @ApiProperty({ example: '2026-12-20' })
  @IsDateOnly()
  date: string;
}

export class MonthQueryDto {
  @ApiProperty({ example: '2026-12' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'month must be in YYYY-MM format',
  })
  month: string;
}

// ───────────── Responses (only what the screens use) ─────────────

export class SessionInfoDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who first took the register',
  })
  markedBy: string | null;
  @ApiProperty() markedAt: Date;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who last changed it, if anyone did',
  })
  updatedBy: string | null;
  @ApiProperty() updatedAt: Date;
}

export class RegisterStudentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ type: Number, nullable: true }) rollNo: number | null;
  @ApiProperty({
    enum: AttendanceStatus,
    nullable: true,
    description: 'null = not marked yet',
  })
  status: AttendanceStatus | null;
  @ApiProperty({ type: String, nullable: true }) remark: string | null;
}

/** How the school calendar treats a day (absent = a plain working day). */
export class CalendarNoteDto {
  @ApiProperty({ enum: DayStatus }) status: DayStatus;
  @ApiProperty({ nullable: true, example: 'Diwali' }) title: string | null;
}

/** A day of the month that isn't a plain working day. */
export class MonthSpecialDayDto extends CalendarNoteDto {
  @ApiProperty({ example: 15, description: 'Day of the month' }) day: number;
}

export class RegisterDto {
  @ApiProperty() date: string;
  @ApiProperty({
    description: 'Whether the signed-in user may save this register',
  })
  canEdit: boolean;
  @ApiProperty({
    type: SessionInfoDto,
    nullable: true,
    description: 'null = not taken yet',
  })
  session: SessionInfoDto | null;
  @ApiProperty({ type: [RegisterStudentDto] }) students: RegisterStudentDto[];
  @ApiProperty({
    type: CalendarNoteDto,
    nullable: true,
    description: 'null = plain working day',
  })
  calendar: CalendarNoteDto | null;
}

export class StatusCountsDto {
  @ApiProperty() PRESENT: number;
  @ApiProperty() ABSENT: number;
  @ApiProperty() LATE: number;
  @ApiProperty() HALF_DAY: number;
  @ApiProperty() LEAVE: number;
}

export class DaySectionDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '5-A' }) name: string;
  @ApiProperty({ type: String, nullable: true }) classTeacher: string | null;
  @ApiProperty({ description: 'Active students' }) strength: number;
  @ApiProperty({ type: SessionInfoDto, nullable: true })
  session: SessionInfoDto | null;
  @ApiProperty({ type: StatusCountsDto }) counts: StatusCountsDto;
}

export class GuardianContactDto {
  @ApiProperty() name: string;
  @ApiProperty() relation: string;
  @ApiProperty() mobile: string;
}

export class AbsenteeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ type: Number, nullable: true }) rollNo: number | null;
  @ApiProperty({ format: 'uuid' }) classId: string;
  @ApiProperty({ type: String, nullable: true }) remark: string | null;
  @ApiProperty({
    type: GuardianContactDto,
    nullable: true,
    description: 'Primary guardian',
  })
  guardian: GuardianContactDto | null;
}

export class DaySummaryDto {
  @ApiProperty() date: string;
  @ApiProperty({ type: [DaySectionDto] }) sections: DaySectionDto[];
  @ApiProperty({ type: [AbsenteeDto], description: 'Students marked Absent' })
  absentees: AbsenteeDto[];
  @ApiProperty({
    type: CalendarNoteDto,
    nullable: true,
    description: 'School-wide; null = plain working day',
  })
  calendar: CalendarNoteDto | null;
}

/** One character per day of the month: P, A, L, H (half day), V (leave), "-" (not marked). */
const MARKS_DOC =
  'One character per day of the month: P present, A absent, L late, H half day, V leave, - not marked';

export class MonthStudentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ type: Number, nullable: true }) rollNo: number | null;
  @ApiProperty({ description: MARKS_DOC, example: 'PPAP-PPLPP' }) marks: string;
}

export class ClassMonthDto {
  @ApiProperty() month: string;
  @ApiProperty({
    type: [Number],
    description: 'Days of the month when the register was taken',
  })
  markedDays: number[];
  @ApiProperty({ type: [MonthStudentDto] }) students: MonthStudentDto[];
  @ApiProperty({
    type: [MonthSpecialDayDto],
    description: 'Holidays, weekly offs and events this month',
  })
  specialDays: MonthSpecialDayDto[];
}

export class StudentMonthDto {
  @ApiProperty() month: string;
  @ApiProperty({ description: MARKS_DOC }) marks: string;
  @ApiProperty({
    type: StatusCountsDto,
    description:
      'Totals for the current academic year, not counting holidays and weekly offs',
  })
  year: StatusCountsDto;
  @ApiProperty({
    type: [MonthSpecialDayDto],
    description: 'Holidays, weekly offs and events this month',
  })
  specialDays: MonthSpecialDayDto[];
}
