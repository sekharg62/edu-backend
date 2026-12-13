import { UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, type TokenService } from '@nestjs/authentication';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

const dto = { schoolCode: 'DPS-KOL', mobile: '9876500001', password: 'Admin@1234' };

function setup(found: unknown) {
  const prisma = {
    user: { findFirst: vi.fn().mockResolvedValue(found), update: vi.fn() },
  } as unknown as PrismaService;
  const hasher = new PasswordHasher({ logN: 10 });
  const tokens = {
    issue: vi.fn().mockResolvedValue({ accessToken: 'jwt', expiresIn: 86400 }),
  } as unknown as TokenService;
  return { service: new AuthService(prisma, hasher, tokens), hasher, tokens };
}

describe('AuthService.login', () => {
  it('still runs the password check when no user matches (no timing leak)', async () => {
    const { service, hasher } = setup(null);
    const verify = vi.spyOn(hasher, 'verify');
    await expect(service.login(dto)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(verify).toHaveBeenCalledWith(dto.password, undefined);
  });

  it('gives the same error for a wrong password as for an unknown user', async () => {
    const { service } = setup(null);
    const unknown = await service.login(dto).catch((e: Error) => e.message);
    const hash = await new PasswordHasher({ logN: 10 }).hash('different-password');
    const { service: s2 } = setup({ id: 'u1', passwordHash: hash, school: { isActive: true } });
    const wrong = await s2.login(dto).catch((e: Error) => e.message);
    expect(wrong).toBe(unknown);
  });

  it('refuses sign-in when the school is deactivated', async () => {
    const passwordHash = await new PasswordHasher({ logN: 10 }).hash(dto.password);
    const { service } = setup({ id: 'u1', passwordHash, school: { isActive: false } });
    await expect(service.login(dto)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('returns a bearer token and the user without the password hash', async () => {
    const hasher = new PasswordHasher({ logN: 10 });
    const passwordHash = await hasher.hash(dto.password);
    const { service } = setup({
      id: 'u1',
      schoolId: 's1',
      name: 'Ritu',
      mobile: dto.mobile,
      email: null,
      roles: ['SCHOOL_ADMIN'],
      passwordHash,
      school: { isActive: true },
    });
    const res = await service.login(dto);
    expect(res).toMatchObject({ accessToken: 'jwt', tokenType: 'Bearer', expiresIn: 86400 });
    expect(res.user).not.toHaveProperty('passwordHash');
    expect(res.user).not.toHaveProperty('school');
  });
});
