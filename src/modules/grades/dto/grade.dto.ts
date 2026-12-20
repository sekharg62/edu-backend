import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsOptional, IsUUID } from 'class-validator';
import { IsWholeNumber, RequiredText } from '../../../common/decorators/field.decorators.js';

export class GradeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'LKG' }) name: string;
  @ApiProperty({ example: 2 }) displayOrder: number;
  @ApiProperty({ description: 'Sections of this grade across all years' }) classCount: number;
}

export class CreateGradeDto {
  @ApiProperty({ example: 'LKG', maxLength: 30 })
  @RequiredText(1, 30)
  name: string;

  @ApiPropertyOptional({ description: 'Position in the list; defaults to the end' })
  @IsOptional()
  @IsWholeNumber(0)
  displayOrder?: number;
}

export class UpdateGradeDto extends PartialType(CreateGradeDto) {}

export class ReorderGradesDto {
  @ApiProperty({ type: [String], description: 'Every grade id, in the new order' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  ids: string[];
}
