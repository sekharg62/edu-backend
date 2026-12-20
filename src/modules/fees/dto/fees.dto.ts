import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  IsDateOnly,
  OptionalText,
  RequiredText,
} from '../../../common/decorators/field.decorators.js';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto.js';
import {
  FeeDueStatus,
  FeeSchedule,
  PaymentMode,
} from '../../../generated/prisma/enums.js';

const MAX_PAISE = 10_00_00_000_00; // ₹10 crore: far above any school fee, stops typos
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// ═════════════ Fee heads ═════════════

export class FeeHeadDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() code: string;
  @ApiProperty({ enum: FeeSchedule }) schedule: FeeSchedule;
  @ApiProperty({
    type: [Number],
    description: 'Months 1–12, for SELECTED_MONTHS',
  })
  months: number[];
  @ApiProperty() dueDay: number;
  @ApiProperty() optional: boolean;
  @ApiProperty() active: boolean;
  @ApiProperty({
    description: 'Has dues, so it can be deactivated but not deleted',
  })
  inUse: boolean;
}

export class CreateFeeHeadDto {
  @ApiProperty({ example: 'Development fee' })
  @RequiredText(2, 60)
  name: string;

  @ApiProperty({
    example: 'DEV',
    description: 'Short code on receipts (letters/numbers, upper-cased)',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z0-9]{2,8}$/, {
    message: 'code must be 2–8 letters or numbers',
  })
  code: string;

  @ApiProperty({ enum: FeeSchedule })
  @IsEnum(FeeSchedule)
  schedule: FeeSchedule;

  @ApiPropertyOptional({
    type: [Number],
    example: [4, 10],
    description: 'Required for SELECTED_MONTHS',
  })
  @ValidateIf(
    (o: CreateFeeHeadDto) =>
      o.schedule === FeeSchedule.SELECTED_MONTHS || o.months !== undefined,
  )
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(12)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(12, { each: true })
  months?: number[];

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 28 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(28)
  dueDay?: number;

  @ApiPropertyOptional({
    default: false,
    description: 'Charged only to students it is assigned to',
  })
  @IsOptional()
  @IsBoolean()
  optional?: boolean;
}

export class UpdateFeeHeadDto extends PartialType(CreateFeeHeadDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

// ═════════════ Class amounts (structure) ═════════════

export class YearQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Defaults to the current academic year',
  })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;
}

export class StructureCellDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() gradeId: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() feeHeadId: string;
  @ApiProperty({ example: 150000 })
  @IsInt()
  @Min(1)
  @Max(MAX_PAISE)
  amountPaise: number;
}

export class FeeStructureDto {
  @ApiProperty({ format: 'uuid' }) academicYearId: string;
  @ApiProperty({
    type: [StructureCellDto],
    description: 'Only filled cells; a missing cell means not charged',
  })
  cells: StructureCellDto[];
}

export class SaveStructureDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() academicYearId: string;

  @ApiProperty({
    type: [StructureCellDto],
    description: 'The whole grid; cells left out are cleared',
  })
  @IsArray()
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => StructureCellDto)
  cells: StructureCellDto[];
}

// ═════════════ Per-student settings ═════════════

export class StudentFeeSettingDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() feeHeadId: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'null = the class amount; 0 = free',
  })
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(0)
  @Max(MAX_PAISE)
  amountPaise: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Route 3' })
  @OptionalText(100)
  note?: string | null;
}

export class SaveStudentFeeSettingsDto {
  @ApiProperty({
    type: [StudentFeeSettingDto],
    description: 'All settings for the current year; others are removed',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => StudentFeeSettingDto)
  items: StudentFeeSettingDto[];
}

// ═════════════ Dues ═════════════

export class GenerateDuesDto {
  @ApiProperty({ example: '2026-04' })
  @Matches(MONTH, { message: 'month must be in YYYY-MM format' })
  month: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Only these classes (grades); default all',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  gradeIds?: string[];

  @ApiPropertyOptional({ description: 'Only count what would be created' })
  @IsOptional()
  @IsBoolean()
  preview?: boolean;
}

export class GenerateHeadDto {
  @ApiProperty() name: string;
  @ApiProperty() dues: number;
  @ApiProperty() totalPaise: number;
}

export class GenerateResultDto {
  @ApiProperty() preview: boolean;
  @ApiProperty({ description: 'Students who get at least one new due' })
  students: number;
  @ApiProperty() dues: number;
  @ApiProperty() totalPaise: number;
  @ApiProperty({ type: [GenerateHeadDto] }) byHead: GenerateHeadDto[];
  @ApiProperty({ description: 'Dues that already existed and were skipped' })
  skipped: number;
}

export const DUE_ACTIONS = ['DISCOUNT', 'WAIVE', 'RESTORE'] as const;
export type DueAction = (typeof DUE_ACTIONS)[number];

export class UpdateDueDto {
  @ApiProperty({ enum: DUE_ACTIONS })
  @IsIn(DUE_ACTIONS)
  action: DueAction;

  @ApiPropertyOptional({ description: 'For DISCOUNT: the new discount' })
  @ValidateIf((o: UpdateDueDto) => o.action === 'DISCOUNT')
  @IsInt()
  @Min(0)
  @Max(MAX_PAISE)
  discountPaise?: number;

  @ApiPropertyOptional({ example: 'Sibling concession' })
  @ValidateIf((o: UpdateDueDto) => o.action !== 'RESTORE')
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  note?: string;
}

export class FeeDueDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty() dueDate: string;
  @ApiProperty() amountPaise: number;
  @ApiProperty() discountPaise: number;
  @ApiProperty() paidPaise: number;
  @ApiProperty({ enum: FeeDueStatus }) status: FeeDueStatus;
  @ApiProperty({ type: String, nullable: true }) note: string | null;
}

export class OutstandingQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  classId?: string;

  @ApiPropertyOptional({
    description: 'Only students with fees past their due date',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  overdueOnly?: boolean;

  @ApiPropertyOptional({ description: 'Name or admission no' })
  @OptionalText(60)
  search?: string | null;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 2000,
    default: 25,
    description: 'Up to 2000 for a CSV download',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2000)
  limit: number = 25;
}

export class ContactDto {
  @ApiProperty() name: string;
  @ApiProperty() relation: string;
  @ApiProperty() mobile: string;
}

export class OutstandingRowDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() admissionNo: string;
  @ApiProperty() className: string;
  @ApiProperty({ type: Number, nullable: true }) rollNo: number | null;
  @ApiProperty() duePaise: number;
  @ApiProperty() overduePaise: number;
  @ApiProperty({ description: 'Earliest unpaid due date' })
  oldestDueDate: string;
  @ApiProperty({ type: ContactDto, nullable: true })
  guardian: ContactDto | null;
}

export class OutstandingTotalsDto {
  @ApiProperty() students: number;
  @ApiProperty() duePaise: number;
  @ApiProperty() overduePaise: number;
}

export class OutstandingListDto {
  @ApiProperty({ type: [OutstandingRowDto] }) data: OutstandingRowDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
  @ApiProperty({ type: OutstandingTotalsDto }) totals: OutstandingTotalsDto;
}

// ═════════════ Collect ═════════════

export class StudentSearchQueryDto {
  @ApiProperty({ description: 'Name, admission no, or a guardian’s mobile' })
  @RequiredText(2, 60)
  q: string;
}

export class StudentHitDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() admissionNo: string;
  @ApiProperty() className: string;
  @ApiProperty({ type: Number, nullable: true }) rollNo: number | null;
  @ApiProperty() duePaise: number;
}

export class ReceiptRefDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() receiptNo: string;
  @ApiProperty() paidOn: string;
  @ApiProperty() totalPaise: number;
  @ApiProperty({ enum: PaymentMode }) mode: PaymentMode;
  @ApiProperty() cancelled: boolean;
}

export class AccountStudentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() admissionNo: string;
  @ApiProperty() className: string;
  @ApiProperty({ type: Number, nullable: true }) rollNo: number | null;
  @ApiProperty({ type: ContactDto, nullable: true })
  guardian: ContactDto | null;
}

export class StudentAccountDto {
  @ApiProperty({ type: AccountStudentDto }) student: AccountStudentDto;
  @ApiProperty({
    type: [FeeDueDto],
    description: 'Unpaid and part-paid dues, oldest first',
  })
  dues: FeeDueDto[];
  @ApiProperty({
    type: [ReceiptRefDto],
    description: 'This year’s receipts, newest first',
  })
  receipts: ReceiptRefDto[];
  @ApiProperty() paidThisYearPaise: number;
}

export class StudentFeeSummaryDto {
  @ApiProperty() duePaise: number;
  @ApiProperty() overduePaise: number;
  @ApiProperty({ description: 'Paid this academic year' }) paidPaise: number;
}

export class ReceiptLineInputDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() dueId: string;
  @ApiProperty() @IsInt() @Min(1) @Max(MAX_PAISE) amountPaise: number;
}

export class CreateReceiptDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() studentId: string;
  @ApiProperty({ enum: PaymentMode }) @IsEnum(PaymentMode) mode: PaymentMode;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'UPI 412345678901',
  })
  @OptionalText(60)
  reference?: string | null;
  @ApiProperty({ example: '2026-12-21' }) @IsDateOnly() paidOn: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @OptionalText(200)
  note?: string | null;

  @ApiProperty({
    format: 'uuid',
    description:
      'New uuid per receipt; sending the same key again returns the same receipt',
  })
  @IsUUID()
  idempotencyKey: string;

  @ApiProperty({ type: [ReceiptLineInputDto] })
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineInputDto)
  lines: ReceiptLineInputDto[];
}

export class CancelReceiptDto {
  @ApiProperty({ example: 'Wrong student selected' })
  @RequiredText(3, 200)
  reason: string;
}

export class ReceiptStudentDto {
  @ApiProperty() name: string;
  @ApiProperty() admissionNo: string;
  @ApiProperty() className: string;
  @ApiProperty({ type: Number, nullable: true }) rollNo: number | null;
}

export class ReceiptLineDto {
  @ApiProperty() title: string;
  @ApiProperty() amountPaise: number;
}

export class ReceiptCancelDto {
  @ApiProperty() at: Date;
  @ApiProperty({ type: String, nullable: true }) by: string | null;
  @ApiProperty() reason: string;
}

export class ReceiptDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() receiptNo: string;
  @ApiProperty() paidOn: string;
  @ApiProperty({ enum: PaymentMode }) mode: PaymentMode;
  @ApiProperty({ type: String, nullable: true }) reference: string | null;
  @ApiProperty({ type: String, nullable: true }) note: string | null;
  @ApiProperty() totalPaise: number;
  @ApiProperty({ type: ReceiptStudentDto }) student: ReceiptStudentDto;
  @ApiProperty({ type: [ReceiptLineDto] }) lines: ReceiptLineDto[];
  @ApiProperty({ type: String, nullable: true }) collectedBy: string | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: ReceiptCancelDto, nullable: true })
  cancelled: ReceiptCancelDto | null;
}

// ═════════════ Collections ═════════════

export class CollectionsQueryDto {
  @ApiProperty({ example: '2026-12-01' }) @IsDateOnly() from: string;
  @ApiProperty({ example: '2026-12-31' }) @IsDateOnly() to: string;
}

export class ModeTotalDto {
  @ApiProperty({ enum: PaymentMode }) mode: PaymentMode;
  @ApiProperty() totalPaise: number;
  @ApiProperty() count: number;
}

export class DayTotalDto {
  @ApiProperty() date: string;
  @ApiProperty() totalPaise: number;
  @ApiProperty() count: number;
}

export class CollectionReceiptDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() receiptNo: string;
  @ApiProperty() paidOn: string;
  @ApiProperty() studentName: string;
  @ApiProperty() className: string;
  @ApiProperty({ enum: PaymentMode }) mode: PaymentMode;
  @ApiProperty() totalPaise: number;
  @ApiProperty({ type: String, nullable: true }) collectedBy: string | null;
  @ApiProperty() cancelled: boolean;
}

export class CollectionsDto {
  @ApiProperty({ description: 'Excludes cancelled receipts' })
  totalPaise: number;
  @ApiProperty() count: number;
  @ApiProperty({ type: [ModeTotalDto] }) byMode: ModeTotalDto[];
  @ApiProperty({ type: [DayTotalDto] }) byDay: DayTotalDto[];
  @ApiProperty({
    type: [CollectionReceiptDto],
    description: 'All receipts in the range, newest first, cancelled included',
  })
  receipts: CollectionReceiptDto[];
}
