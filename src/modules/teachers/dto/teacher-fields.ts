import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDateString, IsString, MaxLength, ValidateIf } from 'class-validator';

/** Empty strings become null, so a field can be cleared by sending "" or null. */
export function EmptyToNull() {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));
}

/** Optional free-text field: trims, "" → null, max length. */
export function OptionalText(max: number) {
  return applyDecorators(
    EmptyToNull(),
    ValidateIf((_, v) => v !== null && v !== undefined),
    IsString(),
    MaxLength(max),
  );
}

/** Optional calendar date as YYYY-MM-DD; "" → null. */
export function OptionalDate() {
  return applyDecorators(
    EmptyToNull(),
    ValidateIf((_, v) => v !== null && v !== undefined),
    IsDateString({ strict: true }, { message: 'joiningDate must be a date in YYYY-MM-DD format' }),
  );
}
