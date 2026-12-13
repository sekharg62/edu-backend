import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, ValidateIf } from 'class-validator';
import { Trim } from '../../../common/decorators/validation.decorators.js';
import { IsOptionalSchoolPhone } from './school-fields.js';

/** The code is the login identity and cannot be changed. */
export class UpdateSchoolDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 150 })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(2, 150)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Send null or "" to remove' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptionalSchoolPhone()
  phone?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 300 })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(0, 300)
  address?: string;
}
