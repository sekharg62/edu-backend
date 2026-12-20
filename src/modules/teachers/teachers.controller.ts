import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { CreateTeacherDto } from './dto/create-teacher.dto.js';
import { ListTeachersQueryDto } from './dto/list-teachers-query.dto.js';
import { TeacherDto, TeacherListDto } from './dto/teacher.dto.js';
import { UpdateTeacherDto } from './dto/update-teacher.dto.js';
import { TeachersService } from './teachers.service.js';

/** School admins manage the teachers of their own school. Teachers are stored in the users table. */
@ApiTags('teachers')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Requires the SCHOOL_ADMIN role' })
@Can(SchoolAdminPolicy, 'manage')
@Controller('teachers')
export class TeachersController {
  constructor(private readonly teachers: TeachersService) {}

  @Post()
  @ApiOperation({ summary: 'Add a teacher to your school' })
  @ApiCreatedResponse({ type: TeacherDto })
  @ApiConflictResponse({ description: 'Mobile number or employee code already used in this school' })
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateTeacherDto): Promise<TeacherDto> {
    return this.teachers.create(actor.schoolId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List teachers in your school' })
  @ApiOkResponse({ type: TeacherListDto })
  findAll(@CurrentUser() actor: AuthUser, @Query() query: ListTeachersQueryDto): Promise<TeacherListDto> {
    return this.teachers.findAll(actor.schoolId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a teacher in your school' })
  @ApiOkResponse({ type: TeacherDto })
  @ApiNotFoundResponse()
  findOne(@CurrentUser() actor: AuthUser, @Param('id', new ParseUUIDPipe()) id: string): Promise<TeacherDto> {
    return this.teachers.findOne(actor.schoolId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a teacher’s details, password or admin access' })
  @ApiOkResponse({ type: TeacherDto })
  @ApiBadRequestResponse({ description: 'Would leave the school without a school admin' })
  @ApiConflictResponse({ description: 'Mobile number or employee code already used in this school' })
  @ApiNotFoundResponse()
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateTeacherDto,
  ): Promise<TeacherDto> {
    return this.teachers.update(actor, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a teacher from your school' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiBadRequestResponse({ description: 'Cannot delete yourself or the last school admin' })
  @ApiNotFoundResponse()
  remove(@CurrentUser() actor: AuthUser, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.teachers.remove(actor, id);
  }
}
