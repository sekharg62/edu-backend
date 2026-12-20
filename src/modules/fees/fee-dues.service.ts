import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { fromDateOnly, toDateOnly, todayInSchool } from '../../common/dates.js';
import { paginationMeta } from '../../common/dto/pagination.dto.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  FeeDueStatus,
  FeeSchedule,
  StudentStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  FeeDueDto,
  GenerateDuesDto,
  GenerateResultDto,
  OutstandingListDto,
  OutstandingQueryDto,
  UpdateDueDto,
} from './dto/fees.dto.js';
import {
  currentYear,
  dueStatus,
  monthLabel,
  PRIMARY_GUARDIAN_SELECT,
  SECTION_NAME_SELECT,
  sectionName,
} from './fees.common.js';

export const ONE_TIME_PERIOD = 'ONCE';

const DUE_SELECT = {
  id: true,
  title: true,
  dueDate: true,
  amountPaise: true,
  discountPaise: true,
  paidPaise: true,
  status: true,
  note: true,
} as const;

type DueRow = Prisma.FeeDueGetPayload<{ select: typeof DUE_SELECT }>;
export const toDueDto = (d: DueRow): FeeDueDto => ({
  ...d,
  dueDate: fromDateOnly(d.dueDate),
});

/** Is a head charged in month m (1–12)? One-time heads are handled separately. */
export const chargedInMonth = (
  h: { schedule: FeeSchedule; months: number[] },
  m: number,
) =>
  h.schedule === FeeSchedule.MONTHLY ||
  (h.schedule === FeeSchedule.SELECTED_MONTHS && h.months.includes(m));

@Injectable()
export class FeeDuesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates the month's dues for every active student: each active head charged that month,
   * at the student's own amount if set, otherwise the class amount. One-time heads go to
   * students admitted this year. Existing dues are skipped, so running it twice is safe.
   */
  async generate(
    schoolId: string,
    dto: GenerateDuesDto,
  ): Promise<GenerateResultDto> {
    const year = await currentYear(this.prisma, schoolId);
    const start = fromDateOnly(year.startDate);
    const end = fromDateOnly(year.endDate);
    if (dto.month < start.slice(0, 7) || dto.month > end.slice(0, 7)) {
      throw new BadRequestException(
        `Pick a month inside the current academic year (${year.name})`,
      );
    }
    const m = Number(dto.month.slice(5, 7));

    const heads = (
      await this.prisma.feeHead.findMany({
        where: { schoolId, active: true },
        select: {
          id: true,
          name: true,
          schedule: true,
          months: true,
          dueDay: true,
          optional: true,
        },
      })
    ).filter(
      (h) => h.schedule === FeeSchedule.ONE_TIME || chargedInMonth(h, m),
    );
    const empty: GenerateResultDto = {
      preview: !!dto.preview,
      students: 0,
      dues: 0,
      totalPaise: 0,
      byHead: [],
      skipped: 0,
    };
    if (!heads.length) return empty;

    const students = await this.prisma.student.findMany({
      where: {
        schoolId,
        status: StudentStatus.ACTIVE,
        class: {
          academicYearId: year.id,
          ...(dto.gradeIds?.length && { gradeId: { in: dto.gradeIds } }),
        },
      },
      select: {
        id: true,
        admissionDate: true,
        class: { select: { gradeId: true } },
      },
    });
    if (!students.length) return empty;

    const headIds = heads.map((h) => h.id);
    const [cells, settings, existing] = await Promise.all([
      this.prisma.feeStructure.findMany({
        where: {
          schoolId,
          academicYearId: year.id,
          feeHeadId: { in: headIds },
        },
        select: { gradeId: true, feeHeadId: true, amountPaise: true },
      }),
      this.prisma.studentFeeHead.findMany({
        where: {
          schoolId,
          academicYearId: year.id,
          feeHeadId: { in: headIds },
        },
        select: { studentId: true, feeHeadId: true, amountPaise: true },
      }),
      this.prisma.feeDue.findMany({
        where: {
          schoolId,
          feeHeadId: { in: headIds },
          period: { in: [dto.month, ONE_TIME_PERIOD] },
        },
        select: { studentId: true, feeHeadId: true, period: true },
      }),
    ]);
    const classAmount = new Map(
      cells.map((c) => [`${c.gradeId}|${c.feeHeadId}`, c.amountPaise]),
    );
    const own = new Map(
      settings.map((s) => [`${s.studentId}|${s.feeHeadId}`, s.amountPaise]),
    );
    const have = new Set(
      existing.map((e) => `${e.studentId}|${e.feeHeadId}|${e.period}`),
    );

    const rows: Prisma.FeeDueCreateManyInput[] = [];
    const byHead = new Map<
      string,
      { name: string; dues: number; totalPaise: number }
    >();
    const studentsHit = new Set<string>();
    let skipped = 0;
    for (const s of students) {
      for (const h of heads) {
        const oneTime = h.schedule === FeeSchedule.ONE_TIME;
        if (oneTime && s.admissionDate < year.startDate) continue; // admission-type fees: new students only
        const key = `${s.id}|${h.id}`;
        if (h.optional && !own.has(key)) continue;
        const amount =
          own.get(key) ?? classAmount.get(`${s.class.gradeId}|${h.id}`);
        if (!amount) continue; // not charged to this class, or set free for this student
        const period = oneTime ? ONE_TIME_PERIOD : dto.month;
        if (have.has(`${key}|${period}`)) {
          skipped++;
          continue;
        }
        rows.push({
          schoolId,
          academicYearId: year.id,
          studentId: s.id,
          feeHeadId: h.id,
          period,
          title: oneTime ? h.name : `${h.name} · ${monthLabel(dto.month)}`,
          amountPaise: amount,
          dueDate: toDateOnly(
            `${dto.month}-${String(h.dueDay).padStart(2, '0')}`,
          ),
        });
        studentsHit.add(s.id);
        const t = byHead.get(h.id) ?? { name: h.name, dues: 0, totalPaise: 0 };
        t.dues++;
        t.totalPaise += amount;
        byHead.set(h.id, t);
      }
    }

    let created = rows.length;
    if (!dto.preview && rows.length) {
      created = 0;
      for (let i = 0; i < rows.length; i += 200) {
        // skipDuplicates: a parallel run can't create the same due twice
        created += (
          await this.prisma.feeDue.createMany({
            data: rows.slice(i, i + 200),
            skipDuplicates: true,
          })
        ).count;
      }
    }
    return {
      preview: !!dto.preview,
      students: studentsHit.size,
      dues: created,
      totalPaise: rows.reduce((sum, r) => sum + r.amountPaise, 0),
      byHead: [...byHead.values()].sort((a, b) => b.totalPaise - a.totalPaise),
      skipped: skipped + (rows.length - created),
    };
  }

  /** Discount, waive, or restore one due. Locked, so a payment at the same moment can't clash. */
  async update(
    schoolId: string,
    id: string,
    dto: UpdateDueDto,
  ): Promise<FeeDueDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM fee_dues WHERE id = ${id}::uuid AND school_id = ${schoolId}::uuid FOR UPDATE`;
      const d = await tx.feeDue.findFirst({
        where: { id, schoolId },
        select: DUE_SELECT,
      });
      if (!d) throw new NotFoundException('Fee not found');

      let data: Prisma.FeeDueUpdateInput;
      if (dto.action === 'WAIVE') {
        if (d.paidPaise > 0)
          throw new BadRequestException(
            'Part of this fee is already paid. Give a discount for the rest instead.',
          );
        data = { status: FeeDueStatus.WAIVED, note: dto.note };
      } else if (dto.action === 'DISCOUNT') {
        if (d.status === FeeDueStatus.WAIVED)
          throw new BadRequestException(
            'This fee is waived. Restore it first.',
          );
        const discount = dto.discountPaise!;
        if (discount > d.amountPaise - d.paidPaise) {
          throw new BadRequestException(
            `The discount can be at most ₹${((d.amountPaise - d.paidPaise) / 100).toLocaleString('en-IN')}`,
          );
        }
        data = {
          discountPaise: discount,
          note: discount ? dto.note : null,
          status: dueStatus(d.amountPaise, discount, d.paidPaise),
        };
      } else {
        data = {
          discountPaise: 0,
          note: null,
          status: dueStatus(d.amountPaise, 0, d.paidPaise),
        };
      }
      return toDueDto(
        await tx.feeDue.update({ where: { id }, data, select: DUE_SELECT }),
      );
    });
  }

  /** Removes a due raised by mistake. Not allowed once any receipt (even cancelled) refers to it. */
  async remove(schoolId: string, id: string): Promise<void> {
    const d = await this.prisma.feeDue.findFirst({
      where: { id, schoolId },
      select: { _count: { select: { lines: true } } },
    });
    if (!d) throw new NotFoundException('Fee not found');
    if (d._count.lines)
      throw new ConflictException(
        'This fee is on a receipt, so it can’t be deleted. Waive it instead.',
      );
    await this.prisma.feeDue.delete({ where: { id } });
  }

  /** Students who owe money, most overdue first, with totals for the filter. */
  async outstanding(
    schoolId: string,
    q: OutstandingQueryDto,
  ): Promise<OutstandingListDto> {
    const today = toDateOnly(todayInSchool());
    const filters = [
      Prisma.sql`d.school_id = ${schoolId}::uuid`,
      Prisma.sql`d.status IN ('UNPAID', 'PARTIAL')`,
      ...(q.classId ? [Prisma.sql`s.class_id = ${q.classId}::uuid`] : []),
      ...(q.gradeId ? [Prisma.sql`c.grade_id = ${q.gradeId}::uuid`] : []),
      ...(q.search
        ? [
            Prisma.sql`(s.name ILIKE ${`%${q.search}%`} OR s.admission_no ILIKE ${`%${q.search}%`})`,
          ]
        : []),
    ];
    const agg = Prisma.sql`
      SELECT d.student_id,
             SUM(d.amount_paise - d.discount_paise - d.paid_paise)::int AS due,
             SUM(CASE WHEN d.due_date < ${today} THEN d.amount_paise - d.discount_paise - d.paid_paise ELSE 0 END)::int AS overdue,
             MIN(d.due_date) AS oldest
      FROM fee_dues d
      JOIN students s ON s.id = d.student_id
      JOIN classes c ON c.id = s.class_id
      WHERE ${Prisma.join(filters, ' AND ')}
      GROUP BY d.student_id
      ${q.overdueOnly ? Prisma.sql`HAVING SUM(CASE WHEN d.due_date < ${today} THEN 1 ELSE 0 END) > 0` : Prisma.empty}`;

    const [[totals], page] = await Promise.all([
      this.prisma.$queryRaw<
        { students: number; due: number | null; overdue: number | null }[]
      >`
        SELECT COUNT(*)::int AS students, SUM(due)::bigint AS due, SUM(overdue)::bigint AS overdue FROM (${agg}) a`,
      this.prisma.$queryRaw<
        { student_id: string; due: number; overdue: number; oldest: Date }[]
      >`
        SELECT a.* FROM (${agg}) a JOIN students s ON s.id = a.student_id
        ORDER BY a.overdue DESC, a.due DESC, s.name
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
    ]);

    const students = await this.prisma.student.findMany({
      where: { id: { in: page.map((r) => r.student_id) } },
      select: {
        id: true,
        name: true,
        admissionNo: true,
        rollNo: true,
        class: { select: SECTION_NAME_SELECT },
        guardians: PRIMARY_GUARDIAN_SELECT,
      },
    });
    const byId = new Map(students.map((s) => [s.id, s]));
    return {
      data: page.map((r) => {
        const s = byId.get(r.student_id)!;
        const g = s.guardians[0];
        return {
          id: s.id,
          name: s.name,
          admissionNo: s.admissionNo,
          className: sectionName(s.class),
          rollNo: s.rollNo,
          duePaise: r.due,
          overduePaise: r.overdue,
          oldestDueDate: fromDateOnly(r.oldest),
          guardian: g
            ? { name: g.name, relation: g.relation, mobile: g.mobile }
            : null,
        };
      }),
      meta: paginationMeta(q.page, q.limit, totals.students),
      totals: {
        students: totals.students,
        duePaise: Number(totals.due ?? 0),
        overduePaise: Number(totals.overdue ?? 0),
      },
    };
  }
}
