import { Policy } from '@nestjs/authorization';
import type { AuthUser } from './auth.types.js';

/** Abilities reserved for users holding the SCHOOL_ADMIN role in their school. */
@Policy()
export class SchoolAdminPolicy {
  manage(user: AuthUser | null) {
    return !!user?.roles.includes('SCHOOL_ADMIN');
  }
}
