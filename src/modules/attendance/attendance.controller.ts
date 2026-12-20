import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { TeachingStaffPolicy } from '../auth/role.policies.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { AttendanceService } from './attendance.service.js';
import {
  ClassMonthDto,
  DayQueryDto,
  DaySummaryDto,
  MonthQueryDto,
  RegisterDto,
  RegisterQueryDto,
  SaveRegisterDto,
  SessionInfoDto,
  StudentMonthDto,
} from './dto/attendance.dto.js';

@ApiTags('attendance')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get('register')
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'A section’s register on a day (school admin or the class teacher)' })
  @ApiOkResponse({ type: RegisterDto })
  @ApiForbiddenResponse({ description: 'Not the class teacher' })
  register(@CurrentUser() u: AuthUser, @Query() q: RegisterQueryDto) {
    return this.attendance.register(u, q.classId, q.date);
  }

  @Put('register')
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'Save a section’s whole register for a day (create or replace)' })
  @ApiOkResponse({ type: SessionInfoDto })
  @ApiForbiddenResponse({ description: 'Not the class teacher, or a teacher editing an older day' })
  save(@CurrentUser() u: AuthUser, @Body() dto: SaveRegisterDto) {
    return this.attendance.save(u, dto);
  }

  @Get('day')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Whole school on a day: per-section counts and absentees' })
  @ApiOkResponse({ type: DaySummaryDto })
  day(@CurrentUser() u: AuthUser, @Query() q: DayQueryDto) {
    return this.attendance.day(u.schoolId, q.date);
  }

  @Get('classes/:classId/month')
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'A section’s monthly register (school admin or the class teacher)' })
  @ApiOkResponse({ type: ClassMonthDto })
  classMonth(@CurrentUser() u: AuthUser, @Param('classId', new ParseUUIDPipe()) classId: string, @Query() q: MonthQueryDto) {
    return this.attendance.classMonth(u, classId, q.month);
  }

  @Get('students/:studentId/month')
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'A student’s month and current-year totals' })
  @ApiOkResponse({ type: StudentMonthDto })
  studentMonth(@CurrentUser() u: AuthUser, @Param('studentId', new ParseUUIDPipe()) studentId: string, @Query() q: MonthQueryDto) {
    return this.attendance.studentMonth(u.schoolId, studentId, q.month);
  }
}
