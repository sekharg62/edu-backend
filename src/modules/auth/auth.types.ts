import type { Role } from '../../generated/prisma/enums.js';

/** The signed-in user as every guard, policy and @CurrentUser() sees it. Never contains the password hash. */
export interface AuthUser {
  id: string;
  schoolId: string;
  name: string;
  mobile: string;
  email: string | null;
  roles: Role[];
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
    refreshTokens: false;
  }
}
