import { BadRequestException } from '@nestjs/common';
import { Role } from '../generated/prisma/enums.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/** Throws 400 unless `teacherId` is a user with the TEACHER role in this school. null/undefined pass. */
export async function assertTeacher(prisma: PrismaService, schoolId: string, teacherId: string | null | undefined) {
  if (!teacherId) return;
  const ok = await prisma.user.count({ where: { id: teacherId, schoolId, roles: { has: Role.TEACHER } } });
  if (!ok) throw new BadRequestException('Choose a teacher from your school');
}

/** Small shape for "who" in responses. */
export const PERSON_SELECT = { id: true, name: true } as const;
