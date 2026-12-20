import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { OptionalText, OptionalUuid, RequiredText } from '../../../common/decorators/field.decorators.js';

export class RefDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

export class GradeRefDto extends RefDto {
  @ApiProperty() displayOrder: number;
}

export class SubjectRefDto extends RefDto {
  @ApiProperty({ type: String, nullable: true }) code: string | null;
}

export class ClassSubjectDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: SubjectRefDto }) subject: SubjectRefDto;
  @ApiProperty({ type: RefDto, nullable: true }) teacher: RefDto | null;
}

export class ClassDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '5-A', description: 'Grade name + section, for display' }) name: string;
  @ApiProperty({ format: 'uuid' }) academicYearId: string;
  @ApiProperty({ example: 'A' }) section: string;
  @ApiProperty({ type: String, nullable: true }) room: string | null;
  @ApiProperty({ type: GradeRefDto }) grade: GradeRefDto;
  @ApiProperty({ type: RefDto, nullable: true }) classTeacher: RefDto | null;
  @ApiProperty() studentCount: number;
  @ApiProperty() subjectCount: number;
}

export class ClassDetailDto extends ClassDto {
  @ApiProperty({ type: [ClassSubjectDto] }) subjects: ClassSubjectDto[];
}

export class ListClassesQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the current academic year' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;

  @ApiPropertyOptional({ description: 'Only sections where I am class teacher or take a subject' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  mine?: boolean;
}

export class CreateClassDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the current academic year' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  gradeId: string;

  @ApiPropertyOptional({ example: 'A', default: 'A', maxLength: 10 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @RequiredText(1, 10)
  section?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @OptionalUuid()
  classTeacherId?: string | null;

  @ApiPropertyOptional({ example: 'Room 12', maxLength: 30 })
  @OptionalText(30)
  room?: string | null;
}

export class UpdateClassDto extends PartialType(PickType(CreateClassDto, ['section', 'classTeacherId', 'room'] as const)) {}

export class AddClassSubjectDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  subjectId: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @OptionalUuid()
  teacherId?: string | null;
}

export class UpdateClassSubjectDto {
  @ApiProperty({ format: 'uuid', nullable: true, description: 'null to unassign' })
  @OptionalUuid()
  teacherId: string | null;
}

export class CopySubjectsDto {
  @ApiProperty({ format: 'uuid', description: 'Section to copy subjects from' })
  @IsUUID()
  fromClassId: string;

  @ApiPropertyOptional({ default: false, description: 'Also copy the teachers' })
  @IsOptional()
  @IsBoolean()
  withTeachers?: boolean;
}
