import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  addDays,
  fromDateOnly,
  toDateOnly,
  todayInSchool,
} from '../../common/dates.js';
import { isUniqueViolation } from '../../common/prisma-errors.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { FeeDueStatus, PaymentMode } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type {
  CollectionsDto,
  CreateReceiptDto,
  ReceiptDto,
  StudentAccountDto,
  StudentFeeSummaryDto,
  StudentHitDto,
} from './dto/fees.dto.js';
import { toDueDto } from './fee-dues.service.js';
import {
  balanceOf,
  currentYear,
  dueStatus,
  PRIMARY_GUARDIAN_SELECT,
  SECTION_NAME_SELECT,
  sectionName,
} from './fees.common.js';

const OPEN = [FeeDueStatus.UNPAID, FeeDueStatus.PARTIAL];
const MAX_RANGE_DAYS = 92;

const RECEIPT_SELECT = {
  id: true,
  receiptNo: true,
  paidOn: true,
  mode: true,
  reference: true,
  note: true,
  totalPaise: true,
  createdAt: true,
  cancelledAt: true,
  cancelReason: true,
  cancelledBy: { select: { name: true } },
  collectedBy: { select: { name: true } },
  student: {
    select: {
      name: true,
      admissionNo: true,
      rollNo: true,
      class: { select: SECTION_NAME_SELECT },
    },
  },
  lines: {
    select: {
      amountPaise: true,
      due: { select: { title: true, dueDate: true } },
    },
  },
} satisfies Prisma.FeeReceiptSelect;

type ReceiptRow = Prisma.FeeReceiptGetPayload<{
  select: typeof RECEIPT_SELECT;
}>;

function toReceipt(r: ReceiptRow): ReceiptDto {
  return {
    id: r.id,
    receiptNo: r.receiptNo,
    paidOn: fromDateOnly(r.paidOn),
    mode: r.mode,
    reference: r.reference,
    note: r.note,
    totalPaise: r.totalPaise,
    student: {
      name: r.student.name,
      admissionNo: r.student.admissionNo,
      rollNo: r.student.rollNo,
      className: sectionName(r.student.class),
    },
    lines: [...r.lines]
      .sort((a, b) => a.due.dueDate.getTime() - b.due.dueDate.getTime())
      .map((l) => ({ title: l.due.title, amountPaise: l.amountPaise })),
    collectedBy: r.collectedBy?.name ?? null,
    createdAt: r.createdAt,
    cancelled: r.cancelledAt
      ? {
          at: r.cancelledAt,
          by: r.cancelledBy?.name ?? null,
          reason: r.cancelReason ?? '',
        }
      : null,
  };
}

const sumBalance = (
  rows: {
    _sum: {
      amountPaise: number | null;
      discountPaise: number | null;
      paidPaise: number | null;
    };
  }[],
) =>
  rows.reduce(
    (t, r) =>
      t +
      (r._sum.amountPaise ?? 0) -
      (r._sum.discountPaise ?? 0) -
      (r._sum.paidPaise ?? 0),
    0,
  );

@Injectable()
export class FeeReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Quick search for the collect screen: name, admission no, or a guardian's mobile. */
  async search(schoolId: string, q: string): Promise<StudentHitDto[]> {
    const digits = q.replace(/\D/g, '');
    const students = await this.prisma.student.findMany({
      where: {
        schoolId,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { admissionNo: { contains: q, mode: 'insensitive' } },
          ...(digits.length >= 4
            ? [{ guardians: { some: { mobile: { contains: digits } } } }]
            : []),
        ],
      },
      select: {
        id: true,
        name: true,
        admissionNo: true,
        rollNo: true,
        class: { select: SECTION_NAME_SELECT },
      },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
      take: 8,
    });
    const sums = await this.prisma.feeDue.groupBy({
      by: ['studentId'],
      where: {
        schoolId,
        studentId: { in: students.map((s) => s.id) },
        status: { in: OPEN },
      },
      _sum: { amountPaise: true, discountPaise: true, paidPaise: true },
    });
    const due = new Map(sums.map((r) => [r.studentId, sumBalance([r])]));
    return students.map((s) => ({
      id: s.id,
      name: s.name,
      admissionNo: s.admissionNo,
      rollNo: s.rollNo,
      className: sectionName(s.class),
      duePaise: due.get(s.id) ?? 0,
    }));
  }

  /** Everything the collect screen needs for one student. */
  async account(
    schoolId: string,
    studentId: string,
  ): Promise<StudentAccountDto> {
    const year = await currentYear(this.prisma, schoolId);
    const [student, dues, receipts] = await Promise.all([
      this.prisma.student.findFirst({
        where: { id: studentId, schoolId },
        select: {
          id: true,
          name: true,
          admissionNo: true,
          rollNo: true,
          class: { select: SECTION_NAME_SELECT },
          guardians: PRIMARY_GUARDIAN_SELECT,
        },
      }),
      this.prisma.feeDue.findMany({
        where: { schoolId, studentId, status: { in: OPEN } },
        select: {
          id: true,
          title: true,
          dueDate: true,
          amountPaise: true,
          discountPaise: true,
          paidPaise: true,
          status: true,
          note: true,
        },
        orderBy: [{ dueDate: 'asc' }, { title: 'asc' }],
      }),
      this.prisma.feeReceipt.findMany({
        where: { schoolId, studentId, academicYearId: year.id },
        select: {
          id: true,
          receiptNo: true,
          paidOn: true,
          totalPaise: true,
          mode: true,
          cancelledAt: true,
        },
        orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);
    if (!student) throw new NotFoundException('Student not found');
    const g = student.guardians[0];
    return {
      student: {
        id: student.id,
        name: student.name,
        admissionNo: student.admissionNo,
        rollNo: student.rollNo,
        className: sectionName(student.class),
        guardian: g
          ? { name: g.name, relation: g.relation, mobile: g.mobile }
          : null,
      },
      dues: dues.map(toDueDto),
      receipts: receipts.map(({ cancelledAt, paidOn, ...r }) => ({
        ...r,
        paidOn: fromDateOnly(paidOn),
        cancelled: !!cancelledAt,
      })),
      paidThisYearPaise: receipts
        .filter((r) => !r.cancelledAt)
        .reduce((t, r) => t + r.totalPaise, 0),
    };
  }

  /** Three numbers for the student details panel. */
  async summary(
    schoolId: string,
    studentId: string,
  ): Promise<StudentFeeSummaryDto> {
    if (
      !(await this.prisma.student.count({ where: { id: studentId, schoolId } }))
    )
      throw new NotFoundException('Student not found');
    const year = await currentYear(this.prisma, schoolId);
    const today = toDateOnly(todayInSchool());
    const sums = {
      _sum: { amountPaise: true, discountPaise: true, paidPaise: true },
    } as const;
    const [open, overdue, paid] = await Promise.all([
      this.prisma.feeDue.aggregate({
        where: { schoolId, studentId, status: { in: OPEN } },
        ...sums,
      }),
      this.prisma.feeDue.aggregate({
        where: {
          schoolId,
          studentId,
          status: { in: OPEN },
          dueDate: { lt: today },
        },
        ...sums,
      }),
      this.prisma.feeReceipt.aggregate({
        where: {
          schoolId,
          studentId,
          academicYearId: year.id,
          cancelledAt: null,
        },
        _sum: { totalPaise: true },
      }),
    ]);
    return {
      duePaise: sumBalance([open]),
      overduePaise: sumBalance([overdue]),
      paidPaise: paid._sum.totalPaise ?? 0,
    };
  }

  /**
   * Takes a payment. One transaction: locks the dues, checks each amount against what is owed,
   * takes the next receipt number, writes the receipt and its lines, and updates the dues.
   * The same idempotency key returns the first receipt instead of charging twice.
   */
  async create(user: AuthUser, dto: CreateReceiptDto): Promise<ReceiptDto> {
    const schoolId = user.schoolId;
    const replay = await this.byKey(
      schoolId,
      dto.idempotencyKey,
      dto.studentId,
    );
    if (replay) return replay;

    if (!dto.lines.length)
      throw new BadRequestException('Pick at least one fee to pay');
    const ids = dto.lines.map((l) => l.dueId);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('A fee appears twice in the receipt');
    if (dto.paidOn > todayInSchool())
      throw new BadRequestException('The payment date can’t be in the future');
    if (dto.mode !== PaymentMode.CASH && !dto.reference) {
      throw new BadRequestException(
        'Add the transaction, cheque or card reference',
      );
    }
    const year = await currentYear(this.prisma, schoolId);

    try {
      const id = await this.prisma.$transaction(async (tx) => {
        if (
          !(await tx.student.count({ where: { id: dto.studentId, schoolId } }))
        )
          throw new NotFoundException('Student not found');
        await tx.$queryRaw`SELECT id FROM fee_dues WHERE id = ANY(${ids}::uuid[]) AND school_id = ${schoolId}::uuid FOR UPDATE`;
        const dues = await tx.feeDue.findMany({
          where: { id: { in: ids }, schoolId, studentId: dto.studentId },
          select: {
            id: true,
            title: true,
            amountPaise: true,
            discountPaise: true,
            paidPaise: true,
            status: true,
          },
        });
        if (dues.length !== ids.length)
          throw new BadRequestException(
            'A fee in this receipt doesn’t belong to this student',
          );
        const byId = new Map(dues.map((d) => [d.id, d]));
        for (const l of dto.lines) {
          const d = byId.get(l.dueId)!;
          if (d.status === FeeDueStatus.WAIVED)
            throw new BadRequestException(`${d.title} is waived`);
          const owed = balanceOf(d);
          if (l.amountPaise > owed) {
            throw new BadRequestException(
              owed
                ? `${d.title}: only ₹${(owed / 100).toLocaleString('en-IN')} is due`
                : `${d.title} is already paid`,
            );
          }
        }

        const [{ last_no }] = await tx.$queryRaw<{ last_no: number }[]>`
          INSERT INTO fee_receipt_counters (academic_year_id, school_id, last_no) VALUES (${year.id}::uuid, ${schoolId}::uuid, 1)
          ON CONFLICT (academic_year_id) DO UPDATE SET last_no = fee_receipt_counters.last_no + 1
          RETURNING last_no`;
        const receipt = await tx.feeReceipt.create({
          data: {
            schoolId,
            academicYearId: year.id,
            studentId: dto.studentId,
            receiptNo: `${year.name}/${String(last_no).padStart(5, '0')}`,
            totalPaise: dto.lines.reduce((t, l) => t + l.amountPaise, 0),
            mode: dto.mode,
            reference: dto.reference ?? null,
            paidOn: toDateOnly(dto.paidOn),
            note: dto.note ?? null,
            idempotencyKey: dto.idempotencyKey,
            collectedById: user.id,
          },
          select: { id: true },
        });
        await tx.feeReceiptLine.createMany({
          data: dto.lines.map((l) => ({
            schoolId,
            receiptId: receipt.id,
            dueId: l.dueId,
            amountPaise: l.amountPaise,
          })),
        });
        for (const l of dto.lines) {
          const d = byId.get(l.dueId)!;
          const paid = d.paidPaise + l.amountPaise;
          await tx.feeDue.update({
            where: { id: d.id },
            data: {
              paidPaise: paid,
              status: dueStatus(d.amountPaise, d.discountPaise, paid),
            },
          });
        }
        return receipt.id;
      });
      return this.receipt(schoolId, id);
    } catch (error) {
      // Two identical requests at once: the second hits the unique key; return the first one's receipt.
      if (isUniqueViolation(error)) {
        const first = await this.byKey(
          schoolId,
          dto.idempotencyKey,
          dto.studentId,
        );
        if (first) return first;
      }
      throw error;
    }
  }

  async receipt(schoolId: string, id: string): Promise<ReceiptDto> {
    const r = await this.prisma.feeReceipt.findFirst({
      where: { id, schoolId },
      select: RECEIPT_SELECT,
    });
    if (!r) throw new NotFoundException('Receipt not found');
    return toReceipt(r);
  }

  /** Cancels a receipt (never deletes it) and gives the money back to the dues it paid. */
  async cancel(
    user: AuthUser,
    id: string,
    reason: string,
  ): Promise<ReceiptDto> {
    const schoolId = user.schoolId;
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM fee_receipts WHERE id = ${id}::uuid AND school_id = ${schoolId}::uuid FOR UPDATE`;
      const r = await tx.feeReceipt.findFirst({
        where: { id, schoolId },
        select: {
          cancelledAt: true,
          lines: { select: { dueId: true, amountPaise: true } },
        },
      });
      if (!r) throw new NotFoundException('Receipt not found');
      if (r.cancelledAt)
        throw new ConflictException('This receipt is already cancelled');
      const dueIds = r.lines.map((l) => l.dueId);
      await tx.$queryRaw`SELECT id FROM fee_dues WHERE id = ANY(${dueIds}::uuid[]) FOR UPDATE`;
      const dues = await tx.feeDue.findMany({
        where: { id: { in: dueIds } },
        select: {
          id: true,
          amountPaise: true,
          discountPaise: true,
          paidPaise: true,
          status: true,
        },
      });
      const byId = new Map(dues.map((d) => [d.id, d]));
      for (const l of r.lines) {
        const d = byId.get(l.dueId)!;
        const paid = Math.max(0, d.paidPaise - l.amountPaise);
        await tx.feeDue.update({
          where: { id: d.id },
          data: {
            paidPaise: paid,
            status: dueStatus(
              d.amountPaise,
              d.discountPaise,
              paid,
              d.status === FeeDueStatus.WAIVED,
            ),
          },
        });
      }
      await tx.feeReceipt.update({
        where: { id },
        data: {
          cancelledAt: new Date(),
          cancelledById: user.id,
          cancelReason: reason,
        },
      });
    });
    return this.receipt(schoolId, id);
  }

  /** Money received in a date range: totals by mode and by day, and the receipts themselves. */
  async collections(
    schoolId: string,
    from: string,
    to: string,
  ): Promise<CollectionsDto> {
    if (from > to)
      throw new BadRequestException('"from" must be on or before "to"');
    if (to > addDays(from, MAX_RANGE_DAYS - 1))
      throw new BadRequestException(`Pick at most ${MAX_RANGE_DAYS} days`);
    const rows = await this.prisma.feeReceipt.findMany({
      where: {
        schoolId,
        paidOn: { gte: toDateOnly(from), lte: toDateOnly(to) },
      },
      select: {
        id: true,
        receiptNo: true,
        paidOn: true,
        mode: true,
        totalPaise: true,
        cancelledAt: true,
        collectedBy: { select: { name: true } },
        student: {
          select: { name: true, class: { select: SECTION_NAME_SELECT } },
        },
      },
      orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
    });

    const byMode = new Map<
      PaymentMode,
      { totalPaise: number; count: number }
    >();
    const byDay = new Map<string, { totalPaise: number; count: number }>();
    let total = 0;
    let count = 0;
    for (const r of rows) {
      if (r.cancelledAt) continue;
      total += r.totalPaise;
      count++;
      const m = byMode.get(r.mode) ?? { totalPaise: 0, count: 0 };
      m.totalPaise += r.totalPaise;
      m.count++;
      byMode.set(r.mode, m);
      const day = fromDateOnly(r.paidOn);
      const d = byDay.get(day) ?? { totalPaise: 0, count: 0 };
      d.totalPaise += r.totalPaise;
      d.count++;
      byDay.set(day, d);
    }
    return {
      totalPaise: total,
      count,
      byMode: [...byMode]
        .map(([mode, v]) => ({ mode, ...v }))
        .sort((a, b) => b.totalPaise - a.totalPaise),
      byDay: [...byDay]
        .map(([date, v]) => ({ date, ...v }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      receipts: rows.map((r) => ({
        id: r.id,
        receiptNo: r.receiptNo,
        paidOn: fromDateOnly(r.paidOn),
        studentName: r.student.name,
        className: sectionName(r.student.class),
        mode: r.mode,
        totalPaise: r.totalPaise,
        collectedBy: r.collectedBy?.name ?? null,
        cancelled: !!r.cancelledAt,
      })),
    };
  }

  private async byKey(
    schoolId: string,
    key: string,
    studentId: string,
  ): Promise<ReceiptDto | null> {
    const r = await this.prisma.feeReceipt.findUnique({
      where: { schoolId_idempotencyKey: { schoolId, idempotencyKey: key } },
      select: { ...RECEIPT_SELECT, studentId: true },
    });
    if (!r) return null;
    if (r.studentId !== studentId)
      throw new ConflictException(
        'This payment key was already used for another student',
      );
    return toReceipt(r);
  }
}
