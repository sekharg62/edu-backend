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
import {
  CancelReceiptDto,
  CollectionsDto,
  CollectionsQueryDto,
  CreateFeeHeadDto,
  CreateReceiptDto,
  FeeDueDto,
  FeeHeadDto,
  FeeStructureDto,
  GenerateDuesDto,
  GenerateResultDto,
  OutstandingListDto,
  OutstandingQueryDto,
  ReceiptDto,
  SaveStructureDto,
  SaveStudentFeeSettingsDto,
  StudentAccountDto,
  StudentFeeSettingDto,
  StudentFeeSummaryDto,
  StudentHitDto,
  StudentSearchQueryDto,
  UpdateDueDto,
  UpdateFeeHeadDto,
  YearQueryDto,
} from './dto/fees.dto.js';
import { FeeDuesService } from './fee-dues.service.js';
import { FeeReceiptsService } from './fee-receipts.service.js';
import { FeeSetupService } from './fee-setup.service.js';

const uuid = new ParseUUIDPipe();

/** Fees: school admins only for now (an accountant role can be added later). */
@ApiTags('fees')
@ApiBearerAuth()
@Can(SchoolAdminPolicy, 'manage')
@Controller('fees')
export class FeesController {
  constructor(
    private readonly setup: FeeSetupService,
    private readonly dues: FeeDuesService,
    private readonly receipts: FeeReceiptsService,
  ) {}

  // ───────────── Fee heads ─────────────

  @Get('heads')
  @ApiOperation({ summary: 'The school’s fee heads' })
  @ApiOkResponse({ type: [FeeHeadDto] })
  heads(@CurrentUser() u: AuthUser) {
    return this.setup.heads(u.schoolId);
  }

  @Post('heads')
  @ApiOperation({ summary: 'Add a fee head' })
  @ApiCreatedResponse({ type: FeeHeadDto })
  @ApiConflictResponse({ description: 'Name or code already used' })
  createHead(@CurrentUser() u: AuthUser, @Body() dto: CreateFeeHeadDto) {
    return this.setup.createHead(u.schoolId, dto);
  }

  @Patch('heads/:id')
  @ApiOperation({ summary: 'Edit or (de)activate a fee head' })
  @ApiOkResponse({ type: FeeHeadDto })
  updateHead(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateFeeHeadDto,
  ) {
    return this.setup.updateHead(u.schoolId, id, dto);
  }

  @Delete('heads/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a fee head that has no dues' })
  @ApiNoContentResponse()
  removeHead(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.setup.removeHead(u.schoolId, id);
  }

  // ───────────── Class amounts ─────────────

  @Get('structure')
  @ApiOperation({ summary: 'Amount of each fee head per class for a year' })
  @ApiOkResponse({ type: FeeStructureDto })
  structure(@CurrentUser() u: AuthUser, @Query() q: YearQueryDto) {
    return this.setup.structure(u.schoolId, q.academicYearId);
  }

  @Put('structure')
  @ApiOperation({ summary: 'Save the whole class × fee head grid for a year' })
  @ApiOkResponse({ type: FeeStructureDto })
  saveStructure(@CurrentUser() u: AuthUser, @Body() dto: SaveStructureDto) {
    return this.setup.saveStructure(u.schoolId, dto);
  }

  // ───────────── Per student ─────────────

  @Get('students/search')
  @ApiOperation({
    summary:
      'Find a student to collect from (name, admission no, parent’s mobile)',
  })
  @ApiOkResponse({ type: [StudentHitDto] })
  search(@CurrentUser() u: AuthUser, @Query() q: StudentSearchQueryDto) {
    return this.receipts.search(u.schoolId, q.q);
  }

  @Get('students/:id/account')
  @ApiOperation({ summary: 'A student’s unpaid fees and this year’s receipts' })
  @ApiOkResponse({ type: StudentAccountDto })
  account(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.receipts.account(u.schoolId, id);
  }

  @Get('students/:id/summary')
  @ApiOperation({ summary: 'Due, overdue and paid this year' })
  @ApiOkResponse({ type: StudentFeeSummaryDto })
  summary(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.receipts.summary(u.schoolId, id);
  }

  @Get('students/:id/settings')
  @ApiOperation({
    summary: 'Optional fees and own amounts for the student (current year)',
  })
  @ApiOkResponse({ type: [StudentFeeSettingDto] })
  settings(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.setup.studentSettings(u.schoolId, id);
  }

  @Put('students/:id/settings')
  @ApiOperation({
    summary: 'Replace the student’s fee settings (current year)',
  })
  @ApiOkResponse({ type: [StudentFeeSettingDto] })
  saveSettings(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: SaveStudentFeeSettingsDto,
  ) {
    return this.setup.saveStudentSettings(u.schoolId, id, dto.items);
  }

  // ───────────── Dues ─────────────

  @Post('dues/generate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Create a month’s dues for all (or some) classes; preview to only count',
  })
  @ApiOkResponse({ type: GenerateResultDto })
  generate(@CurrentUser() u: AuthUser, @Body() dto: GenerateDuesDto) {
    return this.dues.generate(u.schoolId, dto);
  }

  @Patch('dues/:id')
  @ApiOperation({ summary: 'Discount, waive or restore a due' })
  @ApiOkResponse({ type: FeeDueDto })
  updateDue(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateDueDto,
  ) {
    return this.dues.update(u.schoolId, id, dto);
  }

  @Delete('dues/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a due raised by mistake (only if it is on no receipt)',
  })
  @ApiNoContentResponse()
  removeDue(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.dues.remove(u.schoolId, id);
  }

  @Get('outstanding')
  @ApiOperation({ summary: 'Students who owe fees, most overdue first' })
  @ApiOkResponse({ type: OutstandingListDto })
  outstanding(@CurrentUser() u: AuthUser, @Query() q: OutstandingQueryDto) {
    return this.dues.outstanding(u.schoolId, q);
  }

  // ───────────── Receipts ─────────────

  @Post('receipts')
  @ApiOperation({
    summary: 'Take a payment and issue a receipt (idempotent by key)',
  })
  @ApiCreatedResponse({ type: ReceiptDto })
  createReceipt(@CurrentUser() u: AuthUser, @Body() dto: CreateReceiptDto) {
    return this.receipts.create(u, dto);
  }

  @Get('receipts/:id')
  @ApiOperation({ summary: 'A receipt, for printing' })
  @ApiOkResponse({ type: ReceiptDto })
  receipt(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    return this.receipts.receipt(u.schoolId, id);
  }

  @Post('receipts/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel a receipt with a reason; its dues become unpaid again',
  })
  @ApiOkResponse({ type: ReceiptDto })
  cancel(
    @CurrentUser() u: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: CancelReceiptDto,
  ) {
    return this.receipts.cancel(u, id, dto.reason);
  }

  @Get('collections')
  @ApiOperation({
    summary: 'Money received between two dates (at most 92 days)',
  })
  @ApiOkResponse({ type: CollectionsDto })
  collections(@CurrentUser() u: AuthUser, @Query() q: CollectionsQueryDto) {
    return this.receipts.collections(u.schoolId, q.from, q.to);
  }
}
