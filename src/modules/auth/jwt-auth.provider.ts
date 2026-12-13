import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from './auth.types.js';

/**
 * Verifies `Authorization: Bearer <token>` on every request and loads the
 * user fresh from the database, so a removed user, a deactivated school
 * or a role change takes effect immediately (roles are not in the token).
 */
@Injectable()
export class JwtAuthProvider extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly prisma: PrismaService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this, { order: 1 });
  }

  protected async validate({ sub }: JwtClaims): Promise<AuthUser | null> {
    if (!sub) return null;
    const user = await this.prisma.user.findFirst({
      where: { id: sub, school: { isActive: true } },
      select: { id: true, schoolId: true, name: true, mobile: true, email: true, roles: true },
    });
    return user;
  }
}
