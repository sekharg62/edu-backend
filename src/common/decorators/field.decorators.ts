import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsInt, IsString, IsUUID, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

/** Empty strings become null, so a field can be cleared by sending "" or null. */
export function EmptyToNull() {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));
}

/** Required trimmed text. */
export function RequiredText(min: number, max: number) {
  return applyDecorators(
    Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)),
    IsString(),
    MinLength(min),
    MaxLength(max),
  );
}

/** Optional free text: trims, "" → null, max length. */
export function OptionalText(max: number) {
  return applyDecorators(
    EmptyToNull(),
    ValidateIf((_, v) => v !== null && v !== undefined),
    IsString(),
    MaxLength(max),
  );
}

/** Required calendar date, YYYY-MM-DD. */
export function IsDateOnly() {
  return IsDateString({ strict: true }, { message: '$property must be a date in YYYY-MM-DD format' });
}

/** Optional calendar date, YYYY-MM-DD; "" → null. */
export function OptionalDate() {
  return applyDecorators(EmptyToNull(), ValidateIf((_, v) => v !== null && v !== undefined), IsDateOnly());
}

/** Time of day, HH:mm (24-hour). */
export function IsTimeOfDay() {
  return Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: '$property must be a time in HH:mm format, e.g. 08:30' });
}

/** Optional uuid; "" → null (used to unassign, e.g. a teacher). */
export function OptionalUuid() {
  return applyDecorators(EmptyToNull(), ValidateIf((_, v) => v !== null && v !== undefined), IsUUID());
}

/** Whole number ≥ min, accepting numeric strings. */
export function IsWholeNumber(min = 0) {
  return applyDecorators(Type(() => Number), IsInt(), Min(min));
}
