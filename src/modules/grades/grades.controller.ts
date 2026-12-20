import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { CreateGradeDto, GradeDto, ReorderGradesDto, UpdateGradeDto } from './dto/grade.dto.js';
import { GradesService } from './grades.service.js';

/** The classes a school offers (Nursery, LKG, 1 … 12). Called "grades" in the API. */
@ApiTags('grades')
@ApiBearerAuth()
@Controller('grades')
export class GradesController {
  constructor(private readonly grades: GradesService) {}

  @Get()
  @Can.Anyone()
  @ApiOperation({ summary: 'List the school’s classes in display order' })
  @ApiOkResponse({ type: [GradeDto] })
  findAll(@CurrentUser() u: AuthUser) {
    return this.grades.findAll(u.schoolId);
  }

  @Post()
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Add a class (e.g. "LKG", "5")' })
  @ApiCreatedResponse({ type: GradeDto })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateGradeDto) {
    return this.grades.create(u.schoolId, dto);
  }

  @Put('order')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Reorder all classes' })
  @ApiOkResponse({ type: [GradeDto] })
  reorder(@CurrentUser() u: AuthUser, @Body() dto: ReorderGradesDto) {
    return this.grades.reorder(u.schoolId, dto);
  }

  @Patch(':id')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Rename or move a class' })
  @ApiOkResponse({ type: GradeDto })
  update(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateGradeDto) {
    return this.grades.update(u.schoolId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Delete a class that has no sections' })
  @ApiNoContentResponse()
  remove(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.grades.remove(u.schoolId, id);
  }
}
