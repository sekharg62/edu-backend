import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { IsDateOnly, RequiredText } from '../../../common/decorators/field.decorators.js';

export class AcademicYearDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '2026-27' }) name: string;
  @ApiProperty({ type: String, format: 'date' }) startDate: Date;
  @ApiProperty({ type: String, format: 'date' }) endDate: Date;
  @ApiProperty() isCurrent: boolean;
  @ApiProperty({ description: 'Number of classes (sections) in this year' }) classCount: number;
}

export class CreateAcademicYearDto {
  @ApiProperty({ example: '2026-27', maxLength: 20 })
  @RequiredText(2, 20)
  name: string;

  @ApiProperty({ type: String, format: 'date', example: '2026-04-01' })
  @IsDateOnly()
  startDate: string;

  @ApiProperty({ type: String, format: 'date', example: '2027-03-31' })
  @IsDateOnly()
  endDate: string;

  @ApiPropertyOptional({ description: 'Make this the current year. The school’s first year is always current.' })
  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;
}

export class UpdateAcademicYearDto extends PartialType(CreateAcademicYearDto) {}
