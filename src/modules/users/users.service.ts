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
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { assertAnotherAdmin, deleteStaff } from './delete-staff.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { ListUsersQueryDto, UserListDto } from './dto/list-users-query.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import type { UserDto } from './dto/user.dto.js';

export const DUPLICATE_MOBILE_MESSAGE = 'A user with this mobile number already exists in this school';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  /** Adds a user to the given school. The school always comes from the caller, never the body. */
  async create(schoolId: string, dto: CreateUserDto): Promise<UserDto> {
    const passwordHash = await this.passwordHasher.hash(dto.password);
    try {
      return await this.prisma.user.create({
        data: {
          schoolId,
          name: dto.name,
          mobile: dto.mobile,
          email: dto.email ?? null,
          roles: dto.roles,
          passwordHash,
        },
      });
    } catch (error) {
      // Insert-then-catch, not lookup-then-insert: a lookup first races.
      if (isUniqueViolation(error)) throw new ConflictException(DUPLICATE_MOBILE_MESSAGE);
      throw error;
    }
  }

  async findAll(schoolId: string, query: ListUsersQueryDto): Promise<UserListDto> {
    const { page, limit, search, role } = query;
    const where: Prisma.UserWhereInput = {
      schoolId,
      ...(role && { roles: { has: role } }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { mobile: { contains: search.replace(/\D/g, '') || search } },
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

  /** 404 for a user in another school too, so ids of other schools are never confirmed. */
  async findOne(schoolId: string, id: string): Promise<UserDto> {
    const user = await this.prisma.user.findFirst({ where: { id, schoolId } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto): Promise<UserDto> {
    const target = await this.findOne(actor.schoolId, id);

    const losesAdmin =
      dto.roles !== undefined &&
      target.roles.includes('SCHOOL_ADMIN') &&
      !dto.roles.includes('SCHOOL_ADMIN');

    if (losesAdmin) {
      if (target.id === actor.id) {
        throw new BadRequestException('You cannot remove your own school admin role');
      }
      await assertAnotherAdmin(this.prisma, actor.schoolId, target.id);
    }

    return this.prisma.user.update({
      where: { id: target.id },
      data: {
        name: dto.name,
        email: dto.email,
        roles: dto.roles,
        ...(dto.password && { passwordHash: await this.passwordHasher.hash(dto.password) }),
      },
    });
  }

  /** Deletes a staff account; see `deleteStaff` for what is kept. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    await deleteStaff(this.prisma, actor, await this.findOne(actor.schoolId, id));
  }
}
