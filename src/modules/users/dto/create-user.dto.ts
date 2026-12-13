import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Length } from 'class-validator';
import {
  IsIndianMobile,
  NormalizeEmail,
  Trim,
} from '../../../common/decorators/validation.decorators.js';
import { Role } from '../../../generated/prisma/enums.js';
import { IsNewPassword, IsRoles } from './user-fields.js';

export class CreateUserDto {
  @ApiProperty({ example: 'Amit Das', minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiProperty({ example: '9876500002', description: '10-digit mobile, +91 optional' })
  @IsIndianMobile()
  mobile: string;

  @ApiPropertyOptional({ example: 'amit@dps.edu.in' })
  @NormalizeEmail()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ minLength: 8, maxLength: 128, format: 'password' })
  @IsNewPassword()
  password: string;

  @ApiProperty({ enum: Role, isArray: true, example: [Role.TEACHER] })
  @IsRoles()
  roles: Role[];
}
