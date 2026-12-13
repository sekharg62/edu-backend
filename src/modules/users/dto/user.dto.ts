import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../../../generated/prisma/enums.js';

/** A user as returned by the API (never includes the password hash). */
export class UserDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) schoolId: string;
  @ApiProperty({ example: 'Ritu Sharma' }) name: string;
  @ApiProperty({ example: '9876543210' }) mobile: string;
  @ApiProperty({ type: String, nullable: true, example: 'ritu@dps.edu.in' }) email: string | null;
  @ApiProperty({ enum: Role, isArray: true, example: [Role.TEACHER] }) roles: Role[];
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}
