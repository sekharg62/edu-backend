import { BadRequestException } from '@nestjs/common';
import { Role } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';

/**
 * Deletes a staff account of the actor's school (target already loaded and scoped).
 * They are removed as class teacher, subject teacher and from the timetable; attendance marks,
 * notes and fee receipts they recorded stay, with the link set to null.
 * Shared by `DELETE /users/:id` and `DELETE /teachers/:id`.
 */
export async function deleteStaff(prisma: PrismaService, actor: AuthUser, target: { id: string; roles: Role[] }) {
  if (target.id === actor.id) throw new BadRequestException('You cannot delete your own account');
  if (target.roles.includes(Role.SCHOOL_ADMIN)) await assertAnotherAdmin(prisma, actor.schoolId, target.id);
  const schoolId = actor.schoolId;
  // Assignments point at the user with a school-scoped key, so clear them first, in one transaction.
  await prisma.$transaction([
    prisma.class.updateMany({ where: { schoolId, classTeacherId: target.id }, data: { classTeacherId: null } }),
    prisma.classSubject.updateMany({ where: { schoolId, teacherId: target.id }, data: { teacherId: null } }),
    prisma.timetableEntry.updateMany({ where: { schoolId, teacherId: target.id }, data: { teacherId: null } }),
    prisma.user.delete({ where: { id: target.id } }),
  ]);
}

export async function assertAnotherAdmin(prisma: PrismaService, schoolId: string, exceptId: string) {
  const otherAdmins = await prisma.user.count({
    where: { schoolId, roles: { has: Role.SCHOOL_ADMIN }, id: { not: exceptId } },
  });
  if (otherAdmins === 0) throw new BadRequestException('A school must keep at least one school admin');
}
