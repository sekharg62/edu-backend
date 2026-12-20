import { Policy } from '@nestjs/authorization';
import type { AuthUser } from './auth.types.js';

/**
 * Fees: school admins and FINANCE users (an accountant, or a teacher who also handles fees).
 * Covers everything in the fees module, cancelling receipts included.
 */
@Policy()
export class FinancePolicy {
  manage(user: AuthUser | null) {
    return !!user?.roles.some((r) => r === 'SCHOOL_ADMIN' || r === 'FINANCE');
  }
}

/**
 * Student records, attendance and timetables: school admins and teachers.
 * A FINANCE-only user sees students only through fee search.
 */
@Policy()
export class TeachingStaffPolicy {
  view(user: AuthUser | null) {
    return !!user?.roles.some((r) => r === 'SCHOOL_ADMIN' || r === 'TEACHER');
  }
}
