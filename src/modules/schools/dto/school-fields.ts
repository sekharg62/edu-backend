import { applyDecorators } from '@nestjs/common';
import { IsOptional, IsString, Matches } from 'class-validator';
import { Trim } from '../../../common/decorators/validation.decorators.js';

/** Optional school contact phone: mobile or landline, 6–20 of digits, spaces, +, - */
export function IsOptionalSchoolPhone() {
  return applyDecorators(
    Trim(),
    IsOptional(),
    IsString(),
    Matches(/^[0-9+\-\s]{6,20}$/, { message: 'phone must be 6–20 digits (spaces, + and - allowed)' }),
  );
}
