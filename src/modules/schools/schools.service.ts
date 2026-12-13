import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { isUniqueViolation } from '../../common/prisma-errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuthService } from '../auth/auth.service.js';
import type { RegisterSchoolDto, RegisterSchoolResponseDto } from './dto/register-school.dto.js';
import type { SchoolDto } from './dto/school.dto.js';
import type { UpdateSchoolDto } from './dto/update-school.dto.js';

export const DUPLICATE_CODE_MESSAGE = 'This school code is already taken';

@Injectable()
export class SchoolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
    private readonly auth: AuthService,
  ) {}

  /**
   * Creates the school and its first SCHOOL_ADMIN atomically (nested write =
   * one transaction), then signs the admin in.
   */
  async register({ school, admin }: RegisterSchoolDto): Promise<RegisterSchoolResponseDto> {
    const passwordHash = await this.passwordHasher.hash(admin.password);
    try {
      const created = await this.prisma.school.create({
        data: {
          code: school.code,
          name: school.name,
          email: school.email ?? null,
          phone: school.phone ?? null,
          address: school.address ?? null,
          users: {
            create: {
              name: admin.name,
              mobile: admin.mobile,
              email: admin.email ?? null,
              roles: ['SCHOOL_ADMIN'],
              passwordHash,
            },
          },
        },
        include: { users: true },
      });
      const { users, ...schoolData } = created;
      const user = users[0]!;
      return { ...(await this.auth.issueToken(user.id)), school: schoolData, user };
    } catch (error) {
      // A brand-new school has no users yet, so the only possible clash is the code.
      if (isUniqueViolation(error)) throw new ConflictException(DUPLICATE_CODE_MESSAGE);
      throw error;
    }
  }

  async isCodeAvailable(code: string): Promise<boolean> {
    const found = await this.prisma.school.findUnique({ where: { code }, select: { id: true } });
    return !found;
  }

  async findOne(id: string): Promise<SchoolDto> {
    const school = await this.prisma.school.findUnique({ where: { id } });
    if (!school) throw new NotFoundException('School not found');
    return school;
  }

  update(id: string, dto: UpdateSchoolDto): Promise<SchoolDto> {
    return this.prisma.school.update({
      where: { id },
      data: { name: dto.name, email: dto.email, phone: dto.phone, address: dto.address },
    });
  }
}
