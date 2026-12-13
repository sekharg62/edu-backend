import { applyDecorators } from '@nestjs/common';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { Role } from '../../../generated/prisma/enums.js';

/** Shared rules: one or more distinct roles. */
export function IsRoles() {
  return applyDecorators(
    IsArray(),
    ArrayNotEmpty(),
    ArrayUnique(),
    IsEnum(Role, { each: true, message: `each role must be one of: ${Object.values(Role).join(', ')}` }),
  );
}

/** Shared rules for a new password (strength is checked at sign-up, not sign-in). */
export function IsNewPassword() {
  return applyDecorators(IsString(), MinLength(8), MaxLength(128));
}
