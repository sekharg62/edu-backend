import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { DUPLICATE_EMPLOYEE_CODE, DUPLICATE_TEACHER_MOBILE, TeachersService } from './teachers.service.js';

const admin: AuthUser = {
  id: 'admin-1',
  schoolId: 's1',
  name: 'Ritu',
  mobile: '9876500001',
  email: null,
  roles: ['SCHOOL_ADMIN', 'TEACHER'],
};
const teacher = { id: 't-1', schoolId: 's1', name: 'Amit', mobile: '9876500002', roles: ['TEACHER'] };
const uniqueError = () => new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });

function setup(target: unknown, counts: number[] = [1]) {
  const user = {
    findFirst: vi.fn().mockResolvedValue(target),
    count: vi.fn(),
    create: vi.fn().mockImplementation(({ data }) => ({ id: 'new', ...data })),
    update: vi.fn().mockImplementation(({ data }) => ({ ...(target as object), ...data })),
    delete: vi.fn().mockResolvedValue(target),
  };
  for (const c of counts) user.count.mockResolvedValueOnce(c);
  const unassign = () => ({ updateMany: vi.fn().mockResolvedValue({ count: 0 }) });
  const links = { class: unassign(), classSubject: unassign(), timetableEntry: unassign() };
  const prisma = {
    user,
    ...links,
    $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  } as unknown as PrismaService;
  return { service: new TeachersService(prisma, new PasswordHasher({ logN: 10 })), user, links };
}

describe('TeachersService', () => {
  it('only finds teachers of the caller’s school', async () => {
    const { service, user } = setup(null);
    await expect(service.findOne('s1', 'x')).rejects.toBeInstanceOf(NotFoundException);
    expect(user.findFirst).toHaveBeenCalledWith({ where: { id: 'x', schoolId: 's1', roles: { has: 'TEACHER' } } });
  });

  it('creates a teacher with the TEACHER role, hashed password and staff fields', async () => {
    const { service, user } = setup(null);
    await service.create('s1', {
      name: 'Amit',
      mobile: '9876500002',
      password: 'Teach@1234',
      employeeCode: 'T-01',
      joiningDate: '2024-06-01',
    });
    const data = user.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ schoolId: 's1', roles: ['TEACHER'], employeeCode: 'T-01' });
    expect(data.joiningDate).toEqual(new Date('2024-06-01T00:00:00.000Z'));
    expect(data.passwordHash).not.toBe('Teach@1234');
  });

  it('isAdmin adds the SCHOOL_ADMIN role', async () => {
    const { service, user } = setup(null);
    await service.create('s1', { name: 'Amit', mobile: '9876500002', password: 'Teach@1234', isAdmin: true });
    expect(user.create.mock.calls[0][0].data.roles).toEqual(['TEACHER', 'SCHOOL_ADMIN']);
  });

  it('says which field clashed: mobile', async () => {
    const { service, user } = setup(null, [1]);
    user.create.mockRejectedValue(uniqueError());
    await expect(
      service.create('s1', { name: 'Amit', mobile: '9876500002', password: 'Teach@1234', employeeCode: 'T-01' }),
    ).rejects.toThrow(new ConflictException(DUPLICATE_TEACHER_MOBILE));
  });

  it('says which field clashed: employee code', async () => {
    const { service, user } = setup(null, [0]);
    user.create.mockRejectedValue(uniqueError());
    await expect(
      service.create('s1', { name: 'Amit', mobile: '9876500002', password: 'Teach@1234', employeeCode: 'T-01' }),
    ).rejects.toThrow(new ConflictException(DUPLICATE_EMPLOYEE_CODE));
  });

  it('blocks deleting yourself', async () => {
    const { service, user } = setup({ ...teacher, id: admin.id, roles: admin.roles });
    await expect(service.remove(admin, admin.id)).rejects.toBeInstanceOf(BadRequestException);
    expect(user.delete).not.toHaveBeenCalled();
  });

  it('blocks deleting the last school admin', async () => {
    const { service, user } = setup({ ...teacher, roles: ['TEACHER', 'SCHOOL_ADMIN'] }, [0]);
    await expect(service.remove(admin, teacher.id)).rejects.toBeInstanceOf(BadRequestException);
    expect(user.delete).not.toHaveBeenCalled();
  });

  it('deletes a teacher of the same school', async () => {
    const { service, user, links } = setup(teacher);
    await service.remove(admin, teacher.id);
    expect(user.delete).toHaveBeenCalledWith({ where: { id: teacher.id } });
    // Their class, subject and timetable assignments are cleared in the same transaction.
    expect(links.class.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { classTeacherId: null } }));
    expect(links.classSubject.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { teacherId: null } }));
    expect(links.timetableEntry.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { teacherId: null } }));
  });

  it('blocks removing your own admin access', async () => {
    const { service } = setup({ ...teacher, id: admin.id, roles: admin.roles });
    await expect(service.update(admin, admin.id, { isAdmin: false })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('leaves roles untouched when isAdmin is not sent', async () => {
    const { service, user } = setup(teacher);
    await service.update(admin, teacher.id, { designation: 'PGT Maths' });
    expect(user.update.mock.calls[0][0].data.roles).toBeUndefined();
  });

  it('toggling admin keeps other roles such as FINANCE', async () => {
    const { service, user } = setup({ ...teacher, roles: ['TEACHER', 'FINANCE'] });
    await service.update(admin, teacher.id, { isAdmin: true });
    expect(user.update.mock.calls[0][0].data.roles).toEqual(['TEACHER', 'SCHOOL_ADMIN', 'FINANCE']);
  });
});
