import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { ClassesService } from './classes.service.js';
import {
  AddClassSubjectDto,
  ClassDetailDto,
  ClassDto,
  ClassSubjectDto,
  CopySubjectsDto,
  CreateClassDto,
  ListClassesQueryDto,
  UpdateClassDto,
  UpdateClassSubjectDto,
} from './dto/class.dto.js';

const uuid = () => new ParseUUIDPipe();

/** Sections (e.g. 5-A) of a year, their class teacher, and which teacher takes each subject. */
@ApiTags('classes')
@ApiBearerAuth()
@Controller('classes')
export class ClassesController {
  constructor(private readonly classes: ClassesService) {}

  @Get()
  @Can.Anyone()
  @ApiOperation({ summary: 'List sections of a year (default: current), in class order' })
  @ApiOkResponse({ type: [ClassDto] })
  findAll(@CurrentUser() u: AuthUser, @Query() q: ListClassesQueryDto) {
    return this.classes.findAll(u.schoolId, u.id, q);
  }

  @Get(':id')
  @Can.Anyone()
  @ApiOperation({ summary: 'A section with its subjects and teachers' })
  @ApiOkResponse({ type: ClassDetailDto })
  findOne(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.classes.findOne(u.schoolId, id);
  }

  @Post()
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Add a section (e.g. class 5, section A)' })
  @ApiCreatedResponse({ type: ClassDetailDto })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateClassDto) {
    return this.classes.create(u.schoolId, dto);
  }

  @Patch(':id')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Change section name, class teacher or room' })
  @ApiOkResponse({ type: ClassDetailDto })
  update(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string, @Body() dto: UpdateClassDto) {
    return this.classes.update(u.schoolId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Delete a section with no students' })
  @ApiNoContentResponse()
  remove(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) {
    return this.classes.remove(u.schoolId, id);
  }

  @Post(':id/subjects')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Add a subject to the section, optionally with its teacher' })
  @ApiCreatedResponse({ type: ClassSubjectDto })
  addSubject(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string, @Body() dto: AddClassSubjectDto) {
    return this.classes.addSubject(u.schoolId, id, dto);
  }

  @Post(':id/subjects/copy')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Copy subjects (and optionally teachers) from another section' })
  @ApiCreatedResponse({ type: ClassDetailDto })
  copySubjects(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string, @Body() dto: CopySubjectsDto) {
    return this.classes.copySubjects(u.schoolId, id, dto);
  }

  @Patch(':id/subjects/:subjectEntryId')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Assign or unassign the teacher of a subject in this section' })
  @ApiOkResponse({ type: ClassSubjectDto })
  setTeacher(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid()) id: string,
    @Param('subjectEntryId', uuid()) entryId: string,
    @Body() dto: UpdateClassSubjectDto,
  ) {
    return this.classes.setSubjectTeacher(u.schoolId, id, entryId, dto.teacherId ?? null);
  }

  @Delete(':id/subjects/:subjectEntryId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Remove a subject from the section (and its timetable slots)' })
  @ApiNoContentResponse()
  removeSubject(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string, @Param('subjectEntryId', uuid()) entryId: string) {
    return this.classes.removeSubject(u.schoolId, id, entryId);
  }
}
