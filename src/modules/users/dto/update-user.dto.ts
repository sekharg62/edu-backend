import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, ValidateIf } from 'class-validator';
import { Trim } from '../../../common/decorators/validation.decorators.js';
import { Role } from '../../../generated/prisma/enums.js';
import { IsNewPassword, IsRoles } from './user-fields.js';

/** Every field optional. Mobile is the login identity and cannot be changed here. */
export class UpdateUserDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 100 })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(2, 100)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Send null or "" to remove' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ enum: Role, isArray: true })
  @IsOptional()
  @IsRoles()
  roles?: Role[];

  @ApiPropertyOptional({ minLength: 8, maxLength: 128, format: 'password', description: 'Reset the password' })
  @IsOptional()
  @IsNewPassword()
  password?: string;
}
