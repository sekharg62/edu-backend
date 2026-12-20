import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { CreatePeriodDto, PeriodDto, UpdatePeriodDto } from './dto/period.dto.js';
import { PeriodsService } from './periods.service.js';

@ApiTags('periods')
@ApiBearerAuth()
@Controller('periods')
export class PeriodsController {
  constructor(private readonly periods: PeriodsService) {}

  @Get()
  @Can.Anyone()
  @ApiOperation({ summary: 'Bell timings in time order' })
  @ApiOkResponse({ type: [PeriodDto] })
  findAll(@CurrentUser() u: AuthUser) {
    return this.periods.findAll(u.schoolId);
  }

  @Post()
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Add a period or break (times must not overlap)' })
  @ApiCreatedResponse({ type: PeriodDto })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePeriodDto) {
    return this.periods.create(u.schoolId, dto);
  }

  @Patch(':id')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Change a period’s name, times or break flag' })
  @ApiOkResponse({ type: PeriodDto })
  update(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdatePeriodDto) {
    return this.periods.update(u.schoolId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Delete a period and its timetable slots' })
  @ApiNoContentResponse()
  remove(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.periods.remove(u.schoolId, id);
  }
}
