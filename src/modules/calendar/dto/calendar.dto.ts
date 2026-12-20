import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import {
  IsDateOnly,
  OptionalText,
  RequiredText,
} from '../../../common/decorators/field.decorators.js';
import { CalendarEventType, Weekday } from '../../../generated/prisma/enums.js';
import { DayStatus } from '../calendar.logic.js';

// ───────────── Reading ─────────────

export class CalendarQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Defaults to the current academic year',
  })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: 'Defaults to the year’s first day',
  })
  @IsOptional()
  @IsDateOnly()
  from?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: 'Defaults to the year’s last day',
  })
  @IsOptional()
  @IsDateOnly()
  to?: string;
}

export class CalendarYearDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ type: String, format: 'date' }) startDate: string;
  @ApiProperty({ type: String, format: 'date' }) endDate: string;
}

export class CalendarDayDto {
  @ApiProperty({ type: String, format: 'date' }) date: string;
  @ApiProperty({ enum: DayStatus }) status: DayStatus;
  @ApiProperty({
    enum: Weekday,
    nullable: true,
    description: 'Whose timetable runs; null = no regular periods',
  })
  timetableDay: Weekday | null;
  @ApiProperty({ nullable: true, example: 'Diwali' }) title: string | null;
  @ApiProperty({ type: [String] }) eventIds: string[];
}

export class CalendarEventDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: CalendarEventType }) type: CalendarEventType;
  @ApiProperty({ type: String, format: 'date' }) startDate: string;
  @ApiProperty({ type: String, format: 'date' }) endDate: string;
  @ApiProperty({ type: [String], description: 'Empty = whole school' })
  gradeIds: string[];
  @ApiProperty({ enum: Weekday, nullable: true }) followsDay: Weekday | null;
  @ApiProperty({ nullable: true }) description: string | null;
}

export class DayTotalsDto {
  @ApiProperty() WORKING: number;
  @ApiProperty() WEEKLY_OFF: number;
  @ApiProperty() HOLIDAY: number;
  @ApiProperty() EVENT_DAY: number;
}

export class CalendarDto {
  @ApiProperty({ type: CalendarYearDto }) academicYear: CalendarYearDto;
  @ApiProperty({ type: String, format: 'date' }) from: string;
  @ApiProperty({ type: String, format: 'date' }) to: string;
  @ApiProperty({
    type: [CalendarDayDto],
    description: 'Only days that aren’t plain working days',
  })
  days: CalendarDayDto[];
  @ApiProperty({
    type: [CalendarEventDto],
    description: 'Entries overlapping the range',
  })
  events: CalendarEventDto[];
  @ApiProperty({
    type: DayTotalsDto,
    description: 'Days of each kind in the range (school-wide)',
  })
  totals: DayTotalsDto;
}

// ───────────── Events ─────────────

export class CreateCalendarEventDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  academicYearId: string;

  @ApiProperty({ example: 'Independence Day', maxLength: 80 })
  @RequiredText(2, 80)
  title: string;

  @ApiProperty({ enum: CalendarEventType })
  @IsEnum(CalendarEventType)
  type: CalendarEventType;

  @ApiProperty({ type: String, format: 'date', example: '2026-08-15' })
  @IsDateOnly()
  startDate: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: 'Defaults to startDate (one day)',
  })
  @IsOptional()
  @IsDateOnly()
  endDate?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Only these classes (grades); empty or missing = whole school',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  gradeIds?: string[];

  @ApiPropertyOptional({
    enum: Weekday,
    description: 'Required for WORKING_DAY: whose timetable to follow',
  })
  @ValidateIf(
    (o: CreateCalendarEventDto) =>
      o.type === CalendarEventType.WORKING_DAY || o.followsDay != null,
  )
  @IsEnum(Weekday)
  followsDay?: Weekday | null;

  @ApiPropertyOptional({ maxLength: 300 })
  @OptionalText(300)
  description?: string | null;

  @ApiPropertyOptional({
    description:
      'Save even though attendance was already taken on a day this closes',
  })
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}

export class UpdateCalendarEventDto extends PartialType(
  OmitType(CreateCalendarEventDto, ['academicYearId'] as const),
) {}

// ───────────── Weekly offs ─────────────

export class WeeklyOffRuleDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: String, format: 'date' }) effectiveFrom: string;
  @ApiProperty({ enum: Weekday, isArray: true }) days: Weekday[];
  @ApiProperty({ type: [Number], example: [2, 4] }) saturdayWeeks: number[];
}

export class WeeklyOffQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  academicYearId: string;
}

export class SaveWeeklyOffRuleDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  academicYearId: string;

  @ApiProperty({
    type: String,
    format: 'date',
    description: 'Applies from this date until the next rule',
  })
  @IsDateOnly()
  effectiveFrom: string;

  @ApiProperty({ enum: Weekday, isArray: true, example: ['SUN'] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(6, { message: 'Keep at least one working day in the week' })
  @IsEnum(Weekday, { each: true })
  days: Weekday[];

  @ApiProperty({
    type: [Number],
    example: [2, 4],
    description: 'Saturdays off by week of the month (1–5)',
  })
  @IsArray()
  @ArrayUnique()
  @Type(() => Number)
  @IsInt({ each: true })
  @IsIn([1, 2, 3, 4, 5], { each: true })
  saturdayWeeks: number[];

  @ApiPropertyOptional({
    description:
      'Save even though attendance was already taken on a day this closes',
  })
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}
