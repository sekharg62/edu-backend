import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { AcademicYearsService } from './academic-years.service.js';
import { AcademicYearDto, CreateAcademicYearDto, UpdateAcademicYearDto } from './dto/academic-year.dto.js';

@ApiTags('academic-years')
@ApiBearerAuth()
@Controller('academic-years')
export class AcademicYearsController {
  constructor(private readonly years: AcademicYearsService) {}

  @Get()
  @Can.Anyone()
  @ApiOperation({ summary: 'List academic years, newest first' })
  @ApiOkResponse({ type: [AcademicYearDto] })
  findAll(@CurrentUser() u: AuthUser) {
    return this.years.findAll(u.schoolId);
  }

  @Get('current')
  @Can.Anyone()
  @ApiOperation({ summary: 'The current academic year (404 if none)' })
  @ApiOkResponse({ type: AcademicYearDto })
  current(@CurrentUser() u: AuthUser) {
    return this.years.findCurrent(u.schoolId);
  }

  @Post()
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Create an academic year' })
  @ApiCreatedResponse({ type: AcademicYearDto })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateAcademicYearDto) {
    return this.years.create(u.schoolId, dto);
  }

  @Patch(':id')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Update an academic year, or make it current' })
  @ApiOkResponse({ type: AcademicYearDto })
  update(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateAcademicYearDto) {
    return this.years.update(u.schoolId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Delete an unused, non-current academic year' })
  @ApiNoContentResponse()
  remove(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.years.remove(u.schoolId, id);
  }
}
