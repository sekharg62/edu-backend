import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { UsersService } from './users.service.js';

const admin: AuthUser = {
  id: 'admin-1',
  schoolId: 's1',
  name: 'Ritu',
  mobile: '9876500001',
  email: null,
  roles: ['SCHOOL_ADMIN'],
};

function setup(target: unknown, otherAdmins = 1) {
  const user = {
    findFirst: vi.fn().mockResolvedValue(target),
    count: vi.fn().mockResolvedValue(otherAdmins),
    update: vi.fn().mockImplementation(({ data }) => ({ ...(target as object), ...data })),
    create: vi.fn(),
  };
  const prisma = { user } as unknown as PrismaService;
  return { service: new UsersService(prisma, new PasswordHasher({ logN: 10 })), user };
}

describe('UsersService', () => {
  it('scopes lookups to the caller’s school (404 for other schools)', async () => {
    const { service, user } = setup(null);
    await expect(service.findOne('s1', 'u-other')).rejects.toBeInstanceOf(NotFoundException);
    expect(user.findFirst).toHaveBeenCalledWith({ where: { id: 'u-other', schoolId: 's1' } });
  });

  it('maps a duplicate mobile to 409', async () => {
    const { service, user } = setup(null);
    user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
    );
    await expect(
      service.create('s1', { name: 'Amit', mobile: '9876500002', password: 'Teach@1234', roles: ['TEACHER'] }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('stops an admin removing their own SCHOOL_ADMIN role', async () => {
    const { service } = setup({ ...admin });
    await expect(service.update(admin, admin.id, { roles: ['TEACHER'] })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('stops removing the last school admin', async () => {
    const { service } = setup({ id: 'u2', schoolId: 's1', roles: ['SCHOOL_ADMIN'] }, 0);
    await expect(service.update(admin, 'u2', { roles: ['TEACHER'] })).rejects.toThrow(
      'A school must keep at least one school admin',
    );
  });

  it('lets an admin demote another admin when one remains', async () => {
    const { service } = setup({ id: 'u2', schoolId: 's1', roles: ['SCHOOL_ADMIN', 'TEACHER'] }, 1);
    await expect(service.update(admin, 'u2', { roles: ['TEACHER'] })).resolves.toMatchObject({
      roles: ['TEACHER'],
    });
  });

  it('hashes a reset password instead of storing it', async () => {
    const { service, user } = setup({ id: 'u2', schoolId: 's1', roles: ['TEACHER'] });
    await service.update(admin, 'u2', { password: 'NewPass@123' });
    const data = user.update.mock.calls[0]![0].data;
    expect(data.passwordHash).toMatch(/^\$scrypt|^\$/);
    expect(data).not.toHaveProperty('password');
  });
});
