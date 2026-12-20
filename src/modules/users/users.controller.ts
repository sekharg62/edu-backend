import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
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
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto, UserListDto } from './dto/list-users-query.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserDto } from './dto/user.dto.js';
import { UsersService } from './users.service.js';

/** Manage the teachers and admins of the signed-in admin's own school. */
@ApiTags('users')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Requires the SCHOOL_ADMIN role' })
@Can(SchoolAdminPolicy, 'manage')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  @ApiOperation({ summary: 'Register a teacher or admin in your school' })
  @ApiCreatedResponse({ type: UserDto })
  @ApiConflictResponse({ description: 'Mobile number already registered in this school' })
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateUserDto): Promise<UserDto> {
    return this.users.create(actor.schoolId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List users in your school' })
  @ApiOkResponse({ type: UserListDto })
  findAll(@CurrentUser() actor: AuthUser, @Query() query: ListUsersQueryDto): Promise<UserListDto> {
    return this.users.findAll(actor.schoolId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a user in your school' })
  @ApiOkResponse({ type: UserDto })
  @ApiNotFoundResponse()
  findOne(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<UserDto> {
    return this.users.findOne(actor.schoolId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update roles, details or password of a user in your school' })
  @ApiOkResponse({ type: UserDto })
  @ApiBadRequestResponse({ description: 'Would leave the school without a school admin' })
  @ApiNotFoundResponse()
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserDto> {
    return this.users.update(actor, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a staff account (not yourself, not the last school admin)' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Yourself, or the last school admin' })
  @ApiNotFoundResponse()
  remove(@CurrentUser() actor: AuthUser, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.users.remove(actor, id);
  }
}
