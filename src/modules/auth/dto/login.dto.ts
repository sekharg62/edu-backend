import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsIndianMobile, IsSchoolCode } from '../../../common/decorators/validation.decorators.js';

export class LoginDto {
  @ApiProperty({ example: 'DPS-KOL', description: 'School login code' })
  @IsSchoolCode()
  schoolCode: string;

  @ApiProperty({ example: '9876543210', description: '10-digit mobile, +91 optional' })
  @IsIndianMobile()
  mobile: string;

  @ApiProperty({ example: 'S3cure!pass', format: 'password' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;
}
