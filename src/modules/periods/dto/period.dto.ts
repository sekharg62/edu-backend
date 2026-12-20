import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { IsTimeOfDay, IsWholeNumber, RequiredText } from '../../../common/decorators/field.decorators.js';

export class PeriodDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Period 1' }) name: string;
  @ApiProperty({ example: '08:00' }) startTime: string;
  @ApiProperty({ example: '08:40' }) endTime: string;
  @ApiProperty() displayOrder: number;
  @ApiProperty({ description: 'Breaks (lunch, recess) can’t have subjects' }) isBreak: boolean;
}

export class CreatePeriodDto {
  @ApiProperty({ example: 'Period 1', maxLength: 30 })
  @RequiredText(1, 30)
  name: string;

  @ApiProperty({ example: '08:00' })
  @IsTimeOfDay()
  startTime: string;

  @ApiProperty({ example: '08:40' })
  @IsTimeOfDay()
  endTime: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isBreak?: boolean;
}

export class UpdatePeriodDto extends PartialType(CreatePeriodDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsWholeNumber(0)
  displayOrder?: number;
}
