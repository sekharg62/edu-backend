import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { CreateSubjectDto, SubjectDto, UpdateSubjectDto } from './dto/subject.dto.js';
import { SubjectsService } from './subjects.service.js';

@ApiTags('subjects')
@ApiBearerAuth()
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly subjects: SubjectsService) {}

  @Get()
  @Can.Anyone()
  @ApiOperation({ summary: 'List the school’s subjects' })
  @ApiOkResponse({ type: [SubjectDto] })
  findAll(@CurrentUser() u: AuthUser) {
    return this.subjects.findAll(u.schoolId);
  }

  @Post()
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Add a subject' })
  @ApiCreatedResponse({ type: SubjectDto })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSubjectDto) {
    return this.subjects.create(u.schoolId, dto);
  }

  @Patch(':id')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Rename a subject or change its code' })
  @ApiOkResponse({ type: SubjectDto })
  update(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateSubjectDto) {
    return this.subjects.update(u.schoolId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Delete an unused subject' })
  @ApiNoContentResponse()
  remove(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.subjects.remove(u.schoolId, id);
  }
}
