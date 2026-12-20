import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { OptionalText, RequiredText } from '../../../common/decorators/field.decorators.js';

export class SubjectDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Mathematics' }) name: string;
  @ApiProperty({ type: String, nullable: true, example: 'MATH' }) code: string | null;
  @ApiProperty({ description: 'Number of sections that study this subject' }) classCount: number;
}

export class CreateSubjectDto {
  @ApiProperty({ example: 'Mathematics', maxLength: 60 })
  @RequiredText(1, 60)
  name: string;

  @ApiPropertyOptional({ example: 'MATH', maxLength: 20 })
  @OptionalText(20)
  code?: string | null;
}

export class UpdateSubjectDto extends PartialType(CreateSubjectDto) {}
