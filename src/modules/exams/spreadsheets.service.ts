import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { MarkSheetView, UploadPreview } from './exams.types.js';
import { MarkSheetsService } from './mark-sheets.service.js';
import { markError } from './results.logic.js';

export type Format = 'xlsx' | 'csv';
export interface FileOut {
  buffer: Buffer;
  filename: string;
  contentType: string;
}

const CONTENT_TYPES: Record<Format, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
};
const ABSENT = new Set(['AB', 'A', 'ABS', 'ABSENT']);
const MAX_ROWS = 300;

/** Safe file name part: letters, digits and dashes. */
export const slug = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Excel/CSV in and out: the marks template, its upload preview, and the results export. */
@Injectable()
export class SpreadsheetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sheets: MarkSheetsService,
  ) {}

  // ───────────── Template ─────────────

  async template(user: AuthUser, id: string, format: Format): Promise<FileOut> {
    const sheet = await this.sheets.get(user, id);
    const header = this.templateHeader(sheet);
    const rows = sheet.students.map((s) => {
      const row: (string | number | null)[] = [s.rollNo, s.admissionNo, s.name, s.isAbsent ? 'AB' : s.theory];
      if (sheet.paper.practicalMax !== null) row.push(s.isAbsent ? 'AB' : s.practical);
      return row;
    });
    const name = `${slug(sheet.exam.name)}_${slug(sheet.class.name)}_${slug(sheet.subject.name)}`;
    const help = [
      `${sheet.exam.name}: ${sheet.subject.name}, ${sheet.class.name}`,
      `Theory out of ${sheet.paper.theoryMax}${sheet.paper.practicalMax !== null ? `, practical out of ${sheet.paper.practicalMax}` : ''}.`,
      'Fill the marks columns only. Write AB for a student who was absent. Half marks like 42.5 are fine.',
      "Don't change the Admission No column: it is how each row is matched to a student.",
    ];
    return this.write(format, name, 'Marks', header, rows, help);
  }

  private templateHeader(sheet: MarkSheetView) {
    const header = ['Roll No', 'Admission No', 'Student name', `Theory (out of ${sheet.paper.theoryMax})`];
    if (sheet.paper.practicalMax !== null) header.push(`Practical (out of ${sheet.paper.practicalMax})`);
    return header;
  }

  // ───────────── Upload ─────────────

  /** Reads a filled template and checks every row. Nothing is saved: the app sends the good rows to PUT marks. */
  async preview(user: AuthUser, id: string, file: { buffer: Buffer; originalname: string } | undefined): Promise<UploadPreview> {
    if (!file) throw new BadRequestException('Choose an Excel (.xlsx) or CSV file');
    const sheet = await this.sheets.get(user, id);
    if (!sheet.canEdit) throw new ForbiddenException("These marks can't be changed now");
    const isCsv = /\.csv$/i.test(file.originalname);
    if (!isCsv && !/\.xlsx$/i.test(file.originalname)) throw new BadRequestException('Use an Excel (.xlsx) or CSV file');

    const wb = new ExcelJS.Workbook();
    try {
      if (isCsv) await wb.csv.read(Readable.from(file.buffer));
      else await wb.xlsx.load(file.buffer as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException("This file couldn't be read. Save it again as .xlsx or .csv and retry.");
    }
    const ws = wb.worksheets[0];
    if (!ws) throw new BadRequestException('The file is empty');

    // Find the header row (first row mentioning "admission") and the columns we need.
    let headerRow = 0;
    const cols = { roll: 0, admission: 0, name: 0, theory: 0, practical: 0 };
    for (let r = 1; r <= Math.min(ws.rowCount, 10) && !headerRow; r++) {
      ws.getRow(r).eachCell((cell, c) => {
        const t = cellText(cell.value).toLowerCase();
        if (t.includes('admission')) cols.admission = c;
        else if (t.includes('roll')) cols.roll = c;
        else if (t.includes('theory') || t === 'marks') cols.theory = c;
        else if (t.includes('practical')) cols.practical = c;
        else if (t.includes('name')) cols.name = c;
      });
      if (cols.admission || cols.roll) headerRow = r;
    }
    const fileErrors: string[] = [];
    if (!headerRow) fileErrors.push('No "Admission No" or "Roll No" column found. Start from the downloaded template.');
    if (headerRow && !cols.theory) fileErrors.push('No "Theory" column found');
    if (headerRow && sheet.paper.practicalMax !== null && !cols.practical) fileErrors.push('No "Practical" column found');
    if (fileErrors.length) return { rows: [], missing: [], fileErrors };

    const byAdmission = new Map(sheet.students.map((s) => [s.admissionNo.trim().toUpperCase(), s]));
    const byRoll = new Map(sheet.students.filter((s) => s.rollNo !== null).map((s) => [s.rollNo!, s]));
    const seen = new Set<string>();
    const rows: UploadPreview['rows'] = [];
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const get = (c: number) => (c ? cellText(row.getCell(c).value) : '');
      const admissionNo = get(cols.admission) || null;
      const rollText = get(cols.roll);
      const theoryText = get(cols.theory);
      const practicalText = get(cols.practical);
      if (!admissionNo && !rollText && !theoryText && !practicalText) continue;
      if (rows.length >= MAX_ROWS) {
        fileErrors.push(`Only the first ${MAX_ROWS} rows were read`);
        break;
      }
      const errors: string[] = [];
      const rollNo = rollText && /^\d+$/.test(rollText) ? Number(rollText) : null;
      const student = (admissionNo && byAdmission.get(admissionNo.toUpperCase())) || (!admissionNo && rollNo !== null ? byRoll.get(rollNo) : undefined) || null;
      if (!student) errors.push(admissionNo ? `Admission No ${admissionNo} is not in ${sheet.class.name}` : 'No matching student');
      else if (seen.has(student.id)) errors.push('This student appears twice in the file');
      if (student) seen.add(student.id);

      const t = parseMark(theoryText);
      const p = cols.practical ? parseMark(practicalText) : { value: null, absent: false, error: null };
      const isAbsent = t.absent || p.absent;
      for (const e of [t.error && `Theory: ${t.error}`, p.error && `Practical: ${p.error}`]) if (e) errors.push(e);
      if (!isAbsent) {
        const e = markError(t.value, sheet.paper.theoryMax, 'Theory') ?? markError(p.value, sheet.paper.practicalMax, 'Practical');
        if (e && !t.error && !p.error) errors.push(e);
      }
      rows.push({
        row: r,
        admissionNo: student?.admissionNo ?? admissionNo,
        rollNo: student?.rollNo ?? rollNo,
        name: student?.name ?? (get(cols.name) || null),
        studentId: student?.id ?? null,
        theory: isAbsent ? null : t.value,
        practical: isAbsent ? null : p.value,
        isAbsent,
        blank: !isAbsent && t.value === null && p.value === null,
        errors,
      });
    }
    if (!rows.length) fileErrors.push('No student rows found under the header');
    const missing = sheet.students.filter((s) => !seen.has(s.id)).map((s) => ({ id: s.id, rollNo: s.rollNo, name: s.name }));
    return { rows, missing, fileErrors };
  }

  // ───────────── Writing files ─────────────

  async write(format: Format, name: string, sheetName: string, header: string[], rows: (string | number | null)[][], help: string[] = []): Promise<FileOut> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Edu Manage';
    const ws = wb.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.addRow(header).font = { bold: true };
    for (const r of rows) ws.addRow(r.map((v) => v ?? ''));
    ws.columns.forEach((col, i) => {
      const longest = Math.max(header[i].length, ...rows.map((r) => String(r[i] ?? '').length));
      col.width = Math.min(Math.max(longest + 2, 8), 40);
    });
    if (format === 'xlsx' && help.length) {
      const h = wb.addWorksheet('How to fill');
      help.forEach((line) => h.addRow([line]));
      h.getColumn(1).width = 100;
    }
    const buffer = format === 'csv' ? Buffer.concat([Buffer.from('\uFEFF'), Buffer.from(await wb.csv.writeBuffer())]) : Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, filename: `${name}.${format}`, contentType: CONTENT_TYPES[format] };
  }
}

/** A cell's value as trimmed text (handles numbers, formulas and rich text). */
function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('result' in v && v.result !== undefined) return cellText(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((t) => t.text).join('').trim();
    if ('text' in v) return String(v.text).trim();
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return '';
  }
  return String(v).trim();
}

function parseMark(text: string): { value: number | null; absent: boolean; error: string | null } {
  if (!text) return { value: null, absent: false, error: null };
  if (ABSENT.has(text.toUpperCase())) return { value: null, absent: true, error: null };
  const n = Number(text);
  if (!Number.isFinite(n)) return { value: null, absent: false, error: `"${text}" is not a number or AB` };
  return { value: n, absent: false, error: null };
}
