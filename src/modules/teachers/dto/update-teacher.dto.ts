import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, ValidateIf } from 'class-validator';
import { CreateTeacherDto } from './create-teacher.dto.js';

/**
 * Every field optional. Send null or "" to clear an optional field.
 * Changing the mobile changes the teacher's sign-in number.
 * Admin access is changed with isAdmin; the TEACHER role itself is never removed here.
 */
export class UpdateTeacherDto extends PartialType(OmitType(CreateTeacherDto, ['email'] as const)) {
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Send null or "" to remove' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsEmail()
  email?: string | null;
}
