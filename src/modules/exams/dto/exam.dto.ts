import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { OptionalDate, OptionalText, RequiredText } from '../../../common/decorators/field.decorators.js';
import { ExamKind, ExamStatus } from '../../../generated/prisma/enums.js';

const MARK_NUMBER = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 1 } as const;

// ───────────── Exams ─────────────

export class ExamListQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the current academic year' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({ enum: ExamKind })
  @IsOptional()
  @IsEnum(ExamKind)
  kind?: ExamKind;

  @ApiPropertyOptional({ enum: ExamStatus })
  @IsOptional()
  @IsEnum(ExamStatus)
  status?: ExamStatus;
}

export class CreateExamDto {
  @ApiProperty({ enum: ExamKind, description: 'Teachers can only create CLASS_TEST' })
  @IsEnum(ExamKind)
  kind!: ExamKind;

  @ApiProperty({ example: 'Half-yearly 2026' })
  @RequiredText(1, 80)
  name!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'SCHOOL_EXAM: defaults to the current academic year' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @OptionalDate()
  startDate?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @OptionalDate()
  endDate?: string | null;

  @ApiPropertyOptional({ default: 33, minimum: 0, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  passPercent?: number;

  @ApiPropertyOptional({ description: 'Defaults: true for school exams, false (practice) for class tests. Only admins can turn it on for a class test.' })
  @IsOptional()
  @IsBoolean()
  countsInResult?: boolean;

  // CLASS_TEST only
  @ApiPropertyOptional({ format: 'uuid', description: 'CLASS_TEST: the subject' })
  @ValidateIf((o: CreateExamDto) => o.kind === ExamKind.CLASS_TEST)
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ type: [String], description: 'CLASS_TEST: sections it is for' })
  @ValidateIf((o: CreateExamDto) => o.kind === ExamKind.CLASS_TEST)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  classIds?: string[];

  @ApiPropertyOptional({ description: 'CLASS_TEST: maximum theory marks' })
  @ValidateIf((o: CreateExamDto) => o.kind === ExamKind.CLASS_TEST)
  @IsNumber(MARK_NUMBER)
  @Min(1)
  @Max(1000)
  theoryMax?: number;

  @ApiPropertyOptional({ nullable: true, description: 'CLASS_TEST: maximum practical marks' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(MARK_NUMBER)
  @Min(1)
  @Max(1000)
  practicalMax?: number | null;
}

export class UpdateExamDto {
  @ApiPropertyOptional()
  @IsOptional()
  @RequiredText(1, 80)
  name?: string;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @OptionalDate()
  startDate?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @OptionalDate()
  endDate?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  passPercent?: number;

  @ApiPropertyOptional({ description: 'Admins only' })
  @IsOptional()
  @IsBoolean()
  countsInResult?: boolean;

  @ApiPropertyOptional({ description: 'CLASS_TEST: new maximum theory marks for all its sections' })
  @IsOptional()
  @IsNumber(MARK_NUMBER)
  @Min(1)
  @Max(1000)
  theoryMax?: number;

  @ApiPropertyOptional({ nullable: true, description: 'CLASS_TEST: maximum practical marks; null removes the practical part' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(MARK_NUMBER)
  @Min(1)
  @Max(1000)
  practicalMax?: number | null;
}

export class PaperInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  gradeId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  subjectId!: string;

  @ApiProperty({ example: 80 })
  @IsNumber(MARK_NUMBER)
  @Min(1)
  @Max(1000)
  theoryMax!: number;

  @ApiPropertyOptional({ nullable: true, example: 20 })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(MARK_NUMBER)
  @Min(1)
  @Max(1000)
  practicalMax?: number | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @OptionalDate()
  date?: string | null;
}

export class SavePapersDto {
  @ApiProperty({ type: [PaperInputDto], description: 'The full list: papers left out are removed' })
  @IsArray()
  @ArrayMaxSize(600)
  @ValidateNested({ each: true })
  @Type(() => PaperInputDto)
  papers!: PaperInputDto[];
}

// ───────────── Marks ─────────────

export class MarkInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(MARK_NUMBER)
  theory?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(MARK_NUMBER)
  practical?: number | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isAbsent?: boolean;
}

export class SaveMarksDto {
  @ApiProperty({ type: [MarkInputDto], description: 'Rows to change. A row with no marks and not absent clears that student.' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => MarkInputDto)
  marks!: MarkInputDto[];
}

export class SendBackDto {
  @ApiProperty({ example: 'Roll 12 and 15 look swapped' })
  @RequiredText(1, 500)
  note!: string;
}

export class MineQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the current academic year' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;
}

export class FileFormatQueryDto {
  @ApiPropertyOptional({ enum: ['xlsx', 'csv'], default: 'xlsx' })
  @IsOptional()
  @IsIn(['xlsx', 'csv'])
  format?: 'xlsx' | 'csv';
}

// ───────────── Results ─────────────

export class RemarkInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId!: string;

  @ApiPropertyOptional({ nullable: true, description: 'Empty clears it' })
  @OptionalText(300)
  remark?: string | null;
}

export class SaveRemarksDto {
  @ApiProperty({ type: [RemarkInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => RemarkInputDto)
  remarks!: RemarkInputDto[];
}

export class ExportQueryDto extends FileFormatQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'One section' })
  @IsOptional()
  @IsUUID()
  classId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Every section of one class' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;
}

export class GradeBandInputDto {
  @ApiProperty({ example: 'A+' })
  @RequiredText(1, 10)
  label!: string;

  @ApiProperty({ example: 91 })
  @IsInt()
  @Min(0)
  @Max(100)
  minPercent!: number;
}

export class SaveGradeBandsDto {
  @ApiProperty({ type: [GradeBandInputDto], description: 'Empty = go back to the default A+ … F scale' })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => GradeBandInputDto)
  bands!: GradeBandInputDto[];
}
