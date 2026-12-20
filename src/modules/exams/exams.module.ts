import { Module } from '@nestjs/common';
import { CalendarModule } from '../calendar/calendar.module.js';
import { ExamsController, MarkSheetsController, ResultsController } from './exams.controller.js';
import { ExamsService } from './exams.service.js';
import { MarkSheetsService } from './mark-sheets.service.js';
import { ResultsService } from './results.service.js';
import { SpreadsheetsService } from './spreadsheets.service.js';

@Module({
  imports: [CalendarModule],
  controllers: [ExamsController, MarkSheetsController, ResultsController],
  providers: [ExamsService, MarkSheetsService, ResultsService, SpreadsheetsService],
})
export class ExamsModule {}
