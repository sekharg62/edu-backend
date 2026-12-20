import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiConflictResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { TeachingStaffPolicy } from '../auth/role.policies.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { ClassTimetableQueryDto, SetSlotDto, TimetableEntryDto } from './dto/timetable.dto.js';
import { TimetableService } from './timetable.service.js';

@ApiTags('timetable')
@ApiBearerAuth()
@Controller('timetable')
export class TimetableController {
  constructor(private readonly timetable: TimetableService) {}

  @Get()
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'Weekly timetable of a section' })
  @ApiOkResponse({ type: [TimetableEntryDto] })
  forClass(@CurrentUser() u: AuthUser, @Query() q: ClassTimetableQueryDto) {
    return this.timetable.forClass(u.schoolId, q.classId);
  }

  @Get('school')
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'Every section’s timetable (current year), for the whole-school view' })
  @ApiOkResponse({ type: [TimetableEntryDto] })
  forSchool(@CurrentUser() u: AuthUser) {
    return this.timetable.forSchool(u.schoolId);
  }

  @Get('me')
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'My weekly timetable as a teacher (current year)' })
  @ApiOkResponse({ type: [TimetableEntryDto] })
  mine(@CurrentUser() u: AuthUser) {
    return this.timetable.forTeacher(u.schoolId, u.id);
  }

  @Get('teacher/:teacherId')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'A teacher’s weekly timetable (current year)' })
  @ApiOkResponse({ type: [TimetableEntryDto] })
  forTeacher(@CurrentUser() u: AuthUser, @Param('teacherId', new ParseUUIDPipe()) teacherId: string) {
    return this.timetable.forTeacher(u.schoolId, teacherId);
  }

  @Put('slots')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Set the subject of a section’s slot (day + period)' })
  @ApiOkResponse({ type: TimetableEntryDto })
  @ApiConflictResponse({ description: 'The subject’s teacher already teaches another section in this period' })
  setSlot(@CurrentUser() u: AuthUser, @Body() dto: SetSlotDto) {
    return this.timetable.setSlot(u.schoolId, dto);
  }

  @Delete('slots/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Clear a timetable slot' })
  @ApiNoContentResponse()
  clearSlot(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.timetable.clearSlot(u.schoolId, id);
  }
}
