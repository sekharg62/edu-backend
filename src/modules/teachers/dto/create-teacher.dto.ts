import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, Length } from 'class-validator';
import {
  IsIndianMobile,
  NormalizeEmail,
  Trim,
} from '../../../common/decorators/validation.decorators.js';
import { Gender } from '../../../generated/prisma/enums.js';
import { IsNewPassword } from '../../users/dto/user-fields.js';
import { OptionalDate, OptionalText } from './teacher-fields.js';

export class CreateTeacherDto {
  @ApiProperty({ example: 'Amit Das', minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiProperty({ example: '9876500002', description: '10-digit mobile, +91 optional. Used to sign in.' })
  @IsIndianMobile()
  mobile: string;

  @ApiPropertyOptional({ example: 'amit@dps.edu.in' })
  @NormalizeEmail()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ minLength: 8, maxLength: 128, format: 'password', description: 'First sign-in password' })
  @IsNewPassword()
  password: string;

  @ApiPropertyOptional({ example: 'T-014', maxLength: 30, description: 'Unique within the school' })
  @OptionalText(30)
  employeeCode?: string | null;

  @ApiPropertyOptional({ example: 'PGT Mathematics', maxLength: 100 })
  @OptionalText(100)
  designation?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', example: '2024-06-01' })
  @OptionalDate()
  joiningDate?: string | null;

  @ApiPropertyOptional({ enum: Gender })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender | null;

  @ApiPropertyOptional({ maxLength: 300 })
  @OptionalText(300)
  address?: string | null;

  @ApiPropertyOptional({ default: false, description: 'Also make this teacher a school admin' })
  @IsOptional()
  @IsBoolean()
  isAdmin?: boolean;
}
