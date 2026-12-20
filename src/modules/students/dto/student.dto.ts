import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  EmptyToNull,
  IsWholeNumber,
  OptionalDate,
  OptionalText,
  RequiredText,
} from '../../../common/decorators/field.decorators.js';
import { IsIndianMobile, Trim } from '../../../common/decorators/validation.decorators.js';
import { PaginationMetaDto, PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { Gender, GuardianRelation, StudentStatus } from '../../../generated/prisma/enums.js';

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

// ── Guardians ─────────────────────────────────────────────

export class GuardianInputDto {
  @ApiProperty({ enum: GuardianRelation })
  @IsEnum(GuardianRelation)
  relation: GuardianRelation;

  @ApiProperty({ example: 'Rajesh Sharma' })
  @RequiredText(2, 100)
  name: string;

  @ApiProperty({ example: '9876543210', description: '10-digit mobile, +91 optional' })
  @IsIndianMobile()
  mobile: string;

  @ApiPropertyOptional({ nullable: true })
  @EmptyToNull()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ example: 'Engineer', nullable: true })
  @OptionalText(100)
  occupation?: string | null;

  @ApiPropertyOptional({ description: 'Gets fee reminders and messages. Exactly one guardian is primary.' })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class GuardianDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: GuardianRelation }) relation: GuardianRelation;
  @ApiProperty() name: string;
  @ApiProperty() mobile: string;
  @ApiProperty({ type: String, nullable: true }) email: string | null;
  @ApiProperty({ type: String, nullable: true }) occupation: string | null;
  @ApiProperty() isPrimary: boolean;
}

// ── Students ──────────────────────────────────────────────

export class StudentClassRefDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '5-A' }) name: string;
  @ApiProperty({ format: 'uuid' }) academicYearId: string;
}

export class StudentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'ADM-2026-001' }) admissionNo: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: Gender }) gender: Gender;
  @ApiProperty({ type: String, format: 'date', nullable: true }) dob: Date | null;
  @ApiProperty({ type: String, nullable: true, enum: BLOOD_GROUPS }) bloodGroup: string | null;
  @ApiProperty({ type: String, nullable: true }) photoUrl: string | null;
  @ApiProperty({ type: Number, nullable: true }) rollNo: number | null;
  @ApiProperty({ type: String, nullable: true }) address: string | null;
  @ApiProperty({ type: String, nullable: true }) previousSchool: string | null;
  @ApiProperty({ enum: StudentStatus }) status: StudentStatus;
  @ApiProperty({ type: String, format: 'date' }) admissionDate: Date;
  @ApiProperty({ type: StudentClassRefDto }) class: StudentClassRefDto;
  @ApiProperty({ type: [GuardianDto] }) guardians: GuardianDto[];
}

export class StudentListDto {
  @ApiProperty({ type: [StudentDto] }) data: StudentDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class CreateStudentDto {
  @ApiProperty({ example: 'ADM-2026-001', description: 'Unique within the school' })
  @RequiredText(1, 30)
  admissionNo: string;

  @ApiProperty({ example: 'Riya Sharma' })
  @RequiredText(2, 100)
  name: string;

  @ApiProperty({ enum: Gender })
  @IsEnum(Gender)
  gender: Gender;

  @ApiPropertyOptional({ type: String, format: 'date', example: '2016-05-14' })
  @OptionalDate()
  dob?: string | null;

  @ApiPropertyOptional({ enum: BLOOD_GROUPS, nullable: true })
  @EmptyToNull()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsIn(BLOOD_GROUPS)
  bloodGroup?: string | null;

  @ApiPropertyOptional({ description: 'Link to the photo', nullable: true })
  @OptionalText(500)
  photoUrl?: string | null;

  @ApiProperty({ format: 'uuid', description: 'Section the student studies in' })
  @IsUUID()
  classId: string;

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 1, description: 'Unique within the section' })
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsWholeNumber(1)
  rollNo?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @OptionalText(300)
  address?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @OptionalText(150)
  previousSchool?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', description: 'Defaults to today' })
  @OptionalDate()
  admissionDate?: string | null;

  @ApiPropertyOptional({ enum: StudentStatus, default: StudentStatus.ACTIVE })
  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;

  @ApiProperty({ type: [GuardianInputDto], description: '1 to 4 guardians' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one guardian' })
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => GuardianInputDto)
  guardians: GuardianInputDto[];
}

/** Every field optional. If `guardians` is sent, it replaces the whole guardian list. */
export class UpdateStudentDto extends PartialType(CreateStudentDto) {}

export class ListStudentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the current academic year' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  classId?: string;

  @ApiPropertyOptional({ enum: StudentStatus })
  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;

  @ApiPropertyOptional({ description: 'Name, admission no or guardian mobile' })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
