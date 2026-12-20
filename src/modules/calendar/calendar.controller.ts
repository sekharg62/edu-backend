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
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import { CalendarService } from './calendar.service.js';
import {
  CalendarDto,
  CalendarEventDto,
  CalendarQueryDto,
  CreateCalendarEventDto,
  SaveWeeklyOffRuleDto,
  UpdateCalendarEventDto,
  WeeklyOffQueryDto,
  WeeklyOffRuleDto,
} from './dto/calendar.dto.js';

const NEEDS_CONFIRM =
  'Attendance was already taken on a day this closes (errorCode ATTENDANCE_TAKEN); send confirm: true';

@ApiTags('calendar')
@ApiBearerAuth()
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  @Can.Anyone()
  @ApiOperation({
    summary:
      'Holidays, weekly offs and events of a range (default: the whole current year)',
  })
  @ApiOkResponse({ type: CalendarDto })
  find(@CurrentUser() u: AuthUser, @Query() q: CalendarQueryDto) {
    return this.calendar.calendar(u.schoolId, q);
  }

  @Post('events')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({
    summary: 'Add a holiday, event day, extra working day or note',
  })
  @ApiCreatedResponse({ type: CalendarEventDto })
  @ApiConflictResponse({ description: NEEDS_CONFIRM })
  createEvent(@CurrentUser() u: AuthUser, @Body() dto: CreateCalendarEventDto) {
    return this.calendar.createEvent(u, dto);
  }

  @Patch('events/:id')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Change a calendar entry' })
  @ApiOkResponse({ type: CalendarEventDto })
  @ApiConflictResponse({ description: NEEDS_CONFIRM })
  updateEvent(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCalendarEventDto,
  ) {
    return this.calendar.updateEvent(u.schoolId, id, dto);
  }

  @Delete('events/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Delete a calendar entry' })
  @ApiNoContentResponse()
  removeEvent(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.calendar.removeEvent(u.schoolId, id);
  }

  @Get('weekly-off-rules')
  @Can.Anyone()
  @ApiOperation({
    summary: 'Weekly-off rules of a year, oldest first (none = Sunday off)',
  })
  @ApiOkResponse({ type: [WeeklyOffRuleDto] })
  rules(@CurrentUser() u: AuthUser, @Query() q: WeeklyOffQueryDto) {
    return this.calendar.rules(u.schoolId, q.academicYearId);
  }

  @Put('weekly-off-rules')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({
    summary:
      'Set the weekly offs from a date (replaces a rule starting that day)',
  })
  @ApiOkResponse({ type: WeeklyOffRuleDto })
  @ApiConflictResponse({ description: NEEDS_CONFIRM })
  saveRule(@CurrentUser() u: AuthUser, @Body() dto: SaveWeeklyOffRuleDto) {
    return this.calendar.saveRule(u.schoolId, dto);
  }

  @Delete('weekly-off-rules/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Delete a weekly-off change' })
  @ApiNoContentResponse()
  removeRule(
    @CurrentUser() u: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.calendar.removeRule(u.schoolId, id);
  }
}
