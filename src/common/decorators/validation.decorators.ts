import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const SCHOOL_CODE_REGEX = /^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$/;

/** Strips spaces/dashes and a leading +91 or 0, then checks a 10-digit Indian mobile. */
export function IsIndianMobile() {
  return applyDecorators(
    Transform(({ value }) =>
      typeof value === 'string'
        ? value.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '')
        : value,
    ),
    IsString(),
    Matches(INDIAN_MOBILE_REGEX, {
      message: 'mobile must be a valid 10-digit Indian mobile number',
    }),
  );
}

/** Trims and upper-cases, then checks 3–20 chars of A–Z, 0–9 and inner hyphens. */
export function IsSchoolCode() {
  return applyDecorators(
    Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)),
    IsString(),
    Matches(SCHOOL_CODE_REGEX, {
      message: 'code must be 3–20 characters: letters, digits and hyphens (e.g. DPS-KOL)',
    }),
  );
}

/** Trims surrounding whitespace from string input. */
export function Trim() {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
}

/** Lower-cases and trims an email; empty string becomes undefined. */
export function NormalizeEmail() {
  return Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() || undefined : value,
  );
}
