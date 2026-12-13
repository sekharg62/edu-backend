import { ApiProperty } from '@nestjs/swagger';
import { IsSchoolCode } from '../../../common/decorators/validation.decorators.js';

export class CodeAvailabilityQueryDto {
  @ApiProperty({ example: 'DPS-KOL' })
  @IsSchoolCode()
  code: string;
}

export class CodeAvailabilityDto {
  @ApiProperty({ example: 'DPS-KOL' }) code: string;
  @ApiProperty() available: boolean;
}
