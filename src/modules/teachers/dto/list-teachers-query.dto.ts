import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../../common/decorators/validation.decorators.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';

export class ListTeachersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Matches name, mobile or employee code' })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
