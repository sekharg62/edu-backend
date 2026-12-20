import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { paginationMeta } from '../../common/dto/pagination.dto.js';
import { isUniqueViolation } from '../../common/prisma-errors.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { Role } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { CreateTeacherDto } from './dto/create-teacher.dto.js';
import type { ListTeachersQueryDto } from './dto/list-teachers-query.dto.js';
import type { TeacherDto, TeacherListDto } from './dto/teacher.dto.js';
import type { UpdateTeacherDto } from './dto/update-teacher.dto.js';

export const DUPLICATE_TEACHER_MOBILE = 'A user with this mobile number already exists in this school';
export const DUPLICATE_EMPLOYEE_CODE = 'Another staff member already has this employee code';

/** "2024-06-01" → Date at UTC midnight; null/undefined pass through. */
const toDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00.000Z`);

/** Teachers are users with the TEACHER role. Every query is scoped to the admin's school. */
@Injectable()
export class TeachersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async create(schoolId: string, dto: CreateTeacherDto): Promise<TeacherDto> {
    const passwordHash = await this.passwordHasher.hash(dto.password);
    try {
      return await this.prisma.user.create({
        data: {
          schoolId,
          name: dto.name,
          mobile: dto.mobile,
          email: dto.email ?? null,
          passwordHash,
          roles: dto.isAdmin ? [Role.TEACHER, Role.SCHOOL_ADMIN] : [Role.TEACHER],
          employeeCode: dto.employeeCode ?? null,
          designation: dto.designation ?? null,
          joiningDate: toDate(dto.joiningDate) ?? null,
          gender: dto.gender ?? null,
          address: dto.address ?? null,
        },
      });
    } catch (error) {
      throw await this.toConflict(error, schoolId, dto);
    }
  }

  async findAll(schoolId: string, query: ListTeachersQueryDto): Promise<TeacherListDto> {
    const { page, limit, search } = query;
    const digits = search?.replace(/\D/g, '');
    const where: Prisma.UserWhereInput = {
      schoolId,
      roles: { has: Role.TEACHER },
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { employeeCode: { contains: search, mode: 'insensitive' } },
          ...(digits ? [{ mobile: { contains: digits } }] : []),
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { data, meta: paginationMeta(page, limit, total) };
  }

  /** 404 for a teacher of another school, or a user who is not a teacher. */
  async findOne(schoolId: string, id: string): Promise<TeacherDto> {
    const teacher = await this.prisma.user.findFirst({
      where: { id, schoolId, roles: { has: Role.TEACHER } },
    });
    if (!teacher) throw new NotFoundException('Teacher not found');
    return teacher;
  }

  async update(actor: AuthUser, id: string, dto: UpdateTeacherDto): Promise<TeacherDto> {
    const target = await this.findOne(actor.schoolId, id);

    let roles: Role[] | undefined;
    if (dto.isAdmin !== undefined) {
      const isAdminNow = target.roles.includes(Role.SCHOOL_ADMIN);
      if (isAdminNow && !dto.isAdmin) {
        if (target.id === actor.id) {
          throw new BadRequestException('You cannot remove your own school admin access');
        }
        await this.assertAnotherAdmin(actor.schoolId, target.id);
      }
      roles = dto.isAdmin ? [Role.TEACHER, Role.SCHOOL_ADMIN] : [Role.TEACHER];
    }

    try {
      return await this.prisma.user.update({
        where: { id: target.id },
        data: {
          name: dto.name,
          mobile: dto.mobile,
          email: dto.email,
          roles,
          employeeCode: dto.employeeCode,
          designation: dto.designation,
          joiningDate: toDate(dto.joiningDate),
          gender: dto.gender,
          address: dto.address,
          ...(dto.password && { passwordHash: await this.passwordHasher.hash(dto.password) }),
        },
      });
    } catch (error) {
      throw await this.toConflict(error, actor.schoolId, dto, target.id);
    }
  }

  /**
   * Deletes the teacher's account. They are removed as class teacher, subject teacher and from
   * the timetable; attendance marks, notes and fee receipts they recorded stay (link set to null).
   */
  async remove(actor: AuthUser, id: string): Promise<void> {
    const target = await this.findOne(actor.schoolId, id);
    if (target.id === actor.id) {
      throw new BadRequestException('You cannot delete your own account');
    }
    if (target.roles.includes(Role.SCHOOL_ADMIN)) {
      await this.assertAnotherAdmin(actor.schoolId, target.id);
    }
    const schoolId = actor.schoolId;
    // Assignments point at the teacher with a school-scoped key, so clear them first, in one transaction.
    await this.prisma.$transaction([
      this.prisma.class.updateMany({ where: { schoolId, classTeacherId: target.id }, data: { classTeacherId: null } }),
      this.prisma.classSubject.updateMany({ where: { schoolId, teacherId: target.id }, data: { teacherId: null } }),
      this.prisma.timetableEntry.updateMany({ where: { schoolId, teacherId: target.id }, data: { teacherId: null } }),
      this.prisma.user.delete({ where: { id: target.id } }),
    ]);
  }

  private async assertAnotherAdmin(schoolId: string, exceptId: string) {
    const otherAdmins = await this.prisma.user.count({
      where: { schoolId, roles: { has: Role.SCHOOL_ADMIN }, id: { not: exceptId } },
    });
    if (otherAdmins === 0) {
      throw new BadRequestException('A school must keep at least one school admin');
    }
  }

  /** Turns a unique violation into a 409 that says which field clashed. Anything else is rethrown. */
  private async toConflict(
    error: unknown,
    schoolId: string,
    dto: { mobile?: string; employeeCode?: string | null },
    selfId?: string,
  ): Promise<unknown> {
    if (!isUniqueViolation(error)) return error;
    const notSelf = selfId ? { id: { not: selfId } } : {};
    if (dto.mobile) {
      const clash = await this.prisma.user.count({ where: { schoolId, mobile: dto.mobile, ...notSelf } });
      if (clash) return new ConflictException(DUPLICATE_TEACHER_MOBILE);
    }
    if (dto.employeeCode) return new ConflictException(DUPLICATE_EMPLOYEE_CODE);
    return new ConflictException('Teacher already exists');
  }
}
