import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { LoginResponseDto } from './dto/auth-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';

/** Plain token payload, spread into login and registration responses. */
export interface IssuedAccessToken {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async login({ schoolCode, mobile, password }: LoginDto): Promise<LoginResponseDto> {
    const found = await this.prisma.user.findFirst({
      where: { mobile, school: { code: schoolCode } },
      omit: { passwordHash: false },
      include: { school: { select: { isActive: true } } },
    });

    // Always run the hash check (a dummy one when no user matched) so response
    // time does not reveal which school codes or mobiles are registered.
    const valid = await this.passwordHasher.verify(password, found?.passwordHash);
    if (!found || !valid || !found.school.isActive) {
      throw new UnauthorizedException('Invalid school code, mobile number or password');
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.prisma.user.update({
        where: { id: found.id },
        data: { passwordHash: await this.passwordHasher.hash(password) },
      });
    }

    const { passwordHash: _hash, school: _school, ...user } = found;
    return { ...(await this.issueToken(user.id)), user };
  }

  async issueToken(userId: string): Promise<IssuedAccessToken> {
    const { accessToken, expiresIn } = await this.tokens.issue(userId, { method: 'password' });
    return { accessToken, tokenType: 'Bearer', expiresIn };
  }
}
