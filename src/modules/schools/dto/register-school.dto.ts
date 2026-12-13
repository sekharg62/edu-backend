import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, ValidateNested } from 'class-validator';
import {
  IsIndianMobile,
  IsSchoolCode,
  NormalizeEmail,
  Trim,
} from '../../../common/decorators/validation.decorators.js';
import { IsNewPassword } from '../../users/dto/user-fields.js';
import { UserDto } from '../../users/dto/user.dto.js';
import { AccessTokenDto } from '../../auth/dto/auth-response.dto.js';
import { IsOptionalSchoolPhone } from './school-fields.js';
import { SchoolDto } from './school.dto.js';

export class SchoolDetailsDto {
  @ApiProperty({ example: 'DPS-KOL', description: 'Unique login code: 3–20 letters, digits, hyphens' })
  @IsSchoolCode()
  code: string;

  @ApiProperty({ example: 'Delhi Public School, Kolkata', minLength: 2, maxLength: 150 })
  @Trim()
  @IsString()
  @Length(2, 150)
  name: string;

  @ApiPropertyOptional({ example: 'office@dps.edu.in' })
  @NormalizeEmail()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '033 2440 1234' })
  @IsOptionalSchoolPhone()
  phone?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @Trim()
  @IsOptional()
  @IsString()
  @Length(0, 300)
  address?: string;
}

export class SchoolAdminDetailsDto {
  @ApiProperty({ example: 'Ritu Sharma', minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiProperty({ example: '9876500001', description: '10-digit mobile, +91 optional' })
  @IsIndianMobile()
  mobile: string;

  @ApiPropertyOptional({ example: 'ritu@dps.edu.in' })
  @NormalizeEmail()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ minLength: 8, maxLength: 128, format: 'password' })
  @IsNewPassword()
  password: string;
}

export class RegisterSchoolDto {
  @ApiProperty({ type: SchoolDetailsDto })
  @ValidateNested()
  @Type(() => SchoolDetailsDto)
  school: SchoolDetailsDto;

  @ApiProperty({ type: SchoolAdminDetailsDto, description: 'The first school admin (signs in after registration)' })
  @ValidateNested()
  @Type(() => SchoolAdminDetailsDto)
  admin: SchoolAdminDetailsDto;
}

export class RegisterSchoolResponseDto extends AccessTokenDto {
  @ApiProperty({ type: SchoolDto }) school: SchoolDto;
  @ApiProperty({ type: UserDto }) user: UserDto;
}
