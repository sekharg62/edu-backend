import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsUUID } from 'class-validator';
import { OptionalText } from '../../../common/decorators/field.decorators.js';
import { Weekday } from '../../../generated/prisma/enums.js';
import { RefDto, SubjectRefDto } from '../../classes/dto/class.dto.js';

export class TimetableEntryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: Weekday }) day: Weekday;
  @ApiProperty({ format: 'uuid' }) periodId: string;
  @ApiProperty({ type: RefDto, description: 'Section, e.g. "5-A"' }) class: RefDto;
  @ApiProperty({ type: SubjectRefDto }) subject: SubjectRefDto;
  @ApiProperty({ type: RefDto, nullable: true }) teacher: RefDto | null;
  @ApiProperty({ type: String, nullable: true }) room: string | null;
}

export class ClassTimetableQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classId: string;
}

export class SetSlotDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classId: string;

  @ApiProperty({ enum: Weekday })
  @IsEnum(Weekday)
  day: Weekday;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  periodId: string;

  @ApiProperty({ format: 'uuid', description: 'Must be one of the section’s subjects; its teacher is used' })
  @IsUUID()
  subjectId: string;

  @ApiPropertyOptional({ nullable: true })
  @OptionalText(30)
  room?: string | null;
}
