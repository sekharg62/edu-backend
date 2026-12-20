import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { TeachingStaffPolicy } from '../auth/role.policies.js';
import { SchoolAdminPolicy } from '../auth/school-admin.policy.js';
import {
  CreateExamDto,
  ExamListQueryDto,
  ExportQueryDto,
  FileFormatQueryDto,
  MineQueryDto,
  SaveGradeBandsDto,
  SaveMarksDto,
  SavePapersDto,
  SaveRemarksDto,
  SendBackDto,
  UpdateExamDto,
} from './dto/exam.dto.js';
import { ExamsService } from './exams.service.js';
import { MarkSheetsService } from './mark-sheets.service.js';
import { ResultsService } from './results.service.js';
import { SpreadsheetsService, slug, type FileOut } from './spreadsheets.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);
const download = (f: FileOut) => new StreamableFile(f.buffer, { type: f.contentType, disposition: `attachment; filename="${f.filename}"`, length: f.buffer.length });

@ApiTags('exams')
@ApiBearerAuth()
@Can(TeachingStaffPolicy, 'view')
@Controller('exams')
export class ExamsController {
  constructor(
    private readonly exams: ExamsService,
    private readonly results: ResultsService,
    private readonly files: SpreadsheetsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Exams and class tests of a year (teachers don’t see drafts)' })
  list(@CurrentUser() user: AuthUser, @Query() q: ExamListQueryDto) {
    return this.exams.list(user, q);
  }

  @Get('test-options')
  @ApiOperation({ summary: 'Sections × subjects the user can set a class test for' })
  testOptions(@CurrentUser() user: AuthUser) {
    return this.exams.testOptions(user);
  }

  @Post()
  @ApiOperation({ summary: 'Admins: a school exam (starts as a draft). Teachers: a class test for their subject and sections (opens at once)' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateExamDto) {
    return this.exams.create(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.exams.get(user, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: UpdateExamDto) {
    return this.exams.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.exams.remove(user, id);
  }

  @Put(':id/papers')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'School exam: the full list of class × subject maximum marks' })
  savePapers(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SavePapersDto) {
    return this.exams.savePapers(user, id, dto);
  }

  @Post(':id/open')
  @HttpCode(200)
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Draft → open: creates the mark sheets and adds the dates to the calendar' })
  open(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.exams.open(user, id);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Open → published, once every mark sheet is approved' })
  publish(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.exams.publish(user, id);
  }

  @Post(':id/unpublish')
  @HttpCode(200)
  @Can(SchoolAdminPolicy, 'manage')
  unpublish(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.exams.unpublish(user, id);
  }

  @Get(':id/progress')
  @ApiOperation({ summary: 'Every section × subject sheet and its status' })
  progress(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.exams.progress(user, id);
  }

  @Get(':id/sections/:classId')
  @ApiOperation({ summary: 'A section’s marks in every subject, with totals, grades and rank' })
  section(@CurrentUser() user: AuthUser, @Id() id: string, @Id('classId') classId: string) {
    return this.results.section(user, id, classId);
  }

  @Put(':id/sections/:classId/remarks')
  @ApiOperation({ summary: 'Class teacher: remarks per student' })
  remarks(@CurrentUser() user: AuthUser, @Id() id: string, @Id('classId') classId: string, @Body() dto: SaveRemarksDto) {
    return this.results.saveRemarks(user, id, classId, dto);
  }

  @Post(':id/sections/:classId/approve-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Class teacher: approve every submitted subject of the section' })
  approveAll(@CurrentUser() user: AuthUser, @Id() id: string, @Id('classId') classId: string) {
    return this.results.approveAll(user, id, classId);
  }

  @Get(':id/export')
  @ApiOperation({ summary: 'Results for the print shop as .xlsx or .csv: one section, one class or the whole exam' })
  async export(@CurrentUser() user: AuthUser, @Id() id: string, @Query() q: ExportQueryDto) {
    const { exam, header, rows } = await this.results.exportRows(user, id, { classId: q.classId, gradeId: q.gradeId });
    const scope = rows.length && (q.classId || q.gradeId) ? `_${slug(q.classId ? `${rows[0][0]}-${rows[0][1]}` : String(rows[0][0]))}` : '';
    return download(await this.files.write(q.format ?? 'xlsx', `${slug(exam.name)}${scope}_results`, 'Results', header, rows));
  }
}

@ApiTags('exams')
@ApiBearerAuth()
@Can(TeachingStaffPolicy, 'view')
@Controller('mark-sheets')
export class MarkSheetsController {
  constructor(
    private readonly sheets: MarkSheetsService,
    private readonly files: SpreadsheetsService,
  ) {}

  @Get('mine')
  @ApiOperation({ summary: 'Sheets I fill in, and sections I review as class teacher' })
  mine(@CurrentUser() user: AuthUser, @Query() q: MineQueryDto) {
    return this.sheets.mine(user, q.academicYearId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.sheets.get(user, id);
  }

  @Put(':id/marks')
  @ApiOperation({ summary: 'Save some rows (draft). Empty row = clear; isAbsent = AB' })
  save(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SaveMarksDto) {
    return this.sheets.saveMarks(user, id, dto);
  }

  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.sheets.submit(user, id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.sheets.approve(user, id);
  }

  @Post(':id/send-back')
  @HttpCode(200)
  sendBack(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SendBackDto) {
    return this.sheets.sendBack(user, id, dto.note);
  }

  @Get(':id/template')
  @ApiOperation({ summary: 'Download the sheet as a fill-in template (.xlsx or .csv)' })
  async template(@CurrentUser() user: AuthUser, @Id() id: string, @Query() q: FileFormatQueryDto) {
    return download(await this.files.template(user, id, q.format ?? 'xlsx'));
  }

  @Post(':id/upload')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 1_000_000, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Check a filled template. Saves nothing: send the good rows to PUT marks' })
  upload(@CurrentUser() user: AuthUser, @Id() id: string, @UploadedFile() file: { buffer: Buffer; originalname: string } | undefined) {
    return this.files.preview(user, id, file);
  }
}

@ApiTags('exams')
@ApiBearerAuth()
@Controller()
export class ResultsController {
  constructor(private readonly results: ResultsService) {}

  @Get('grade-bands')
  @Can(TeachingStaffPolicy, 'view')
  bands(@CurrentUser() user: AuthUser) {
    return this.results.bands(user.schoolId);
  }

  @Put('grade-bands')
  @Can(SchoolAdminPolicy, 'manage')
  @ApiOperation({ summary: 'Replace the grading scale; an empty list goes back to the default A+ … F scale' })
  saveBands(@CurrentUser() user: AuthUser, @Body() dto: SaveGradeBandsDto) {
    return this.results.saveBands(user.schoolId, dto);
  }

  @Get('results/students/:id')
  @Can(TeachingStaffPolicy, 'view')
  @ApiOperation({ summary: 'A student’s published results, newest first' })
  student(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.results.student(user, id);
  }
}
