import { ApiProperty } from '@nestjs/swagger';
import { Gender, Role } from '../../../generated/prisma/enums.js';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto.js';

/** A teacher as returned by the API (a user with the TEACHER role; never includes the password hash). */
export class TeacherDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) schoolId: string;
  @ApiProperty({ example: 'Amit Das' }) name: string;
  @ApiProperty({ example: '9876500002' }) mobile: string;
  @ApiProperty({ type: String, nullable: true, example: 'amit@dps.edu.in' }) email: string | null;
  @ApiProperty({ enum: Role, isArray: true, example: [Role.TEACHER] }) roles: Role[];
  @ApiProperty({ type: String, nullable: true, example: 'T-014' }) employeeCode: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'PGT Mathematics' }) designation: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true, example: '2024-06-01' })
  joiningDate: Date | null;
  @ApiProperty({ enum: Gender, nullable: true }) gender: Gender | null;
  @ApiProperty({ type: String, nullable: true }) address: string | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class TeacherListDto {
  @ApiProperty({ type: [TeacherDto] }) data: TeacherDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
