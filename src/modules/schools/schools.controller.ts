import { Body, Controller, Get, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.types.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { CodeAvailabilityDto, CodeAvailabilityQueryDto } from './dto/code-availability.dto.js';
import { RegisterSchoolDto, RegisterSchoolResponseDto } from './dto/register-school.dto.js';
import { SchoolDto } from './dto/school.dto.js';
import { UpdateSchoolDto } from './dto/update-school.dto.js';
import { SchoolsService } from './schools.service.js';

@ApiTags('schools')
@Controller('schools')
export class SchoolsController {
  constructor(private readonly schools: SchoolsService) {}

  @Public()
  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Register a new school with its first school admin (returns a token)' })
  @ApiCreatedResponse({ type: RegisterSchoolResponseDto })
  @ApiConflictResponse({ description: 'School code already taken' })
  @ApiTooManyRequestsResponse()
  register(@Body() dto: RegisterSchoolDto): Promise<RegisterSchoolResponseDto> {
    return this.schools.register(dto);
  }

  @Public()
  @Get('code-availability')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Check whether a school code is free (for the registration form)' })
  @ApiOkResponse({ type: CodeAvailabilityDto })
  async codeAvailability(@Query() { code }: CodeAvailabilityQueryDto): Promise<CodeAvailabilityDto> {
    return { code, available: await this.schools.isCodeAvailable(code) };
  }

  @Get('me')
  @Can.Anyone()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in user’s school' })
  @ApiOkResponse({ type: SchoolDto })
  me(@CurrentUser() user: AuthUser): Promise<SchoolDto> {
    return this.schools.findOne(user.schoolId);
  }

  @Patch('me')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update your school’s details (school admin only)' })
  @ApiOkResponse({ type: SchoolDto })
  @ApiForbiddenResponse({ description: 'Requires the SCHOOL_ADMIN role' })
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateSchoolDto): Promise<SchoolDto> {
    return this.schools.update(user.schoolId, dto);
  }
}
