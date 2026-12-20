import { BadRequestException } from '@nestjs/common';
import { FeeDueStatus } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

export const NO_CURRENT_YEAR =
  'No current academic year. Create one in Academic setup.';

/** The school's current academic year (dates as YYYY-MM-DD), or 400. */
export async function currentYear(prisma: PrismaService, schoolId: string) {
  const y = await prisma.academicYear.findFirst({
    where: { schoolId, isCurrent: true },
    select: { id: true, name: true, startDate: true, endDate: true },
  });
  if (!y) throw new BadRequestException(NO_CURRENT_YEAR);
  return y;
}

/** Year by id (must belong to the school), or the current one. */
export async function yearOrCurrent(
  prisma: PrismaService,
  schoolId: string,
  academicYearId?: string,
) {
  if (!academicYearId) return currentYear(prisma, schoolId);
  const y = await prisma.academicYear.findFirst({
    where: { id: academicYearId, schoolId },
    select: { id: true, name: true, startDate: true, endDate: true },
  });
  if (!y)
    throw new BadRequestException('Choose an academic year from your school');
  return y;
}

/** Status from the amounts. A waived due stays waived. */
export function dueStatus(
  amount: number,
  discount: number,
  paid: number,
  waived = false,
): FeeDueStatus {
  if (waived) return FeeDueStatus.WAIVED;
  if (paid >= amount - discount) return FeeDueStatus.PAID;
  return paid > 0 ? FeeDueStatus.PARTIAL : FeeDueStatus.UNPAID;
}

/** What is still owed on a due. */
export const balanceOf = (d: {
  amountPaise: number;
  discountPaise: number;
  paidPaise: number;
}) => d.amountPaise - d.discountPaise - d.paidPaise;

export const sectionName = (c: { section: string; grade: { name: string } }) =>
  `${c.grade.name}-${c.section}`;

/** Fields that build a section name in a select. */
export const SECTION_NAME_SELECT = {
  section: true,
  grade: { select: { name: true } },
} as const;

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "2026-04" → "Apr 2026" */
export const monthLabel = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** Primary guardian contact in a select. */
export const PRIMARY_GUARDIAN_SELECT = {
  where: { isPrimary: true },
  select: { name: true, relation: true, mobile: true },
  take: 1,
} as const;
