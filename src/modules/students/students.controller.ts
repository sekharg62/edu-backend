import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { TeachingStaffPolicy } from '../auth/role.policies.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { CreateStudentDto, ListStudentsQueryDto, StudentDto, StudentListDto, UpdateStudentDto } from './dto/student.dto.js';
import { StudentsService } from './students.service.js';

@ApiTags('students')
@ApiBearerAuth()
@Controller('students')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get()
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'List students (default: current year), with guardians' })
  @ApiOkResponse({ type: StudentListDto })
  findAll(@CurrentUser() u: AuthUser, @Query() q: ListStudentsQueryDto) {
    return this.students.findAll(u.schoolId, q);
  }

  @Get(':id')
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'One student with guardians' })
  @ApiOkResponse({ type: StudentDto })
  findOne(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.students.findOne(u.schoolId, id);
  }

  @Post()
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Register a student with their guardians' })
  @ApiCreatedResponse({ type: StudentDto })
  @ApiConflictResponse({ description: 'Admission number or roll number already used' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateStudentDto) {
    return this.students.create(u.schoolId, dto);
  }

  @Patch(':id')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Update a student; sending guardians replaces the list' })
  @ApiOkResponse({ type: StudentDto })
  update(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateStudentDto) {
    return this.students.update(u.schoolId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Delete a student (blocked if fee records exist)' })
  @ApiNoContentResponse()
  remove(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.students.remove(u.schoolId, id);
  }
}
