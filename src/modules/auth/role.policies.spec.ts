import { describe, expect, it } from 'vitest';
import type { Role } from '../../generated/prisma/enums.js';
import type { AuthUser } from './auth.types.js';
import { FinancePolicy, TeachingStaffPolicy } from './role.policies.js';

const as = (...roles: Role[]): AuthUser => ({ id: 'u', schoolId: 's', name: 'X', mobile: '9000000000', email: null, roles });

describe('role policies', () => {
  it('fees: admins and finance users, not plain teachers', () => {
    const p = new FinancePolicy();
    expect(p.manage(as('SCHOOL_ADMIN'))).toBe(true);
    expect(p.manage(as('FINANCE'))).toBe(true);
    expect(p.manage(as('TEACHER', 'FINANCE'))).toBe(true);
    expect(p.manage(as('TEACHER'))).toBe(false);
    expect(p.manage(null)).toBe(false);
  });

  it('students, attendance, timetable: admins and teachers, not finance-only users', () => {
    const p = new TeachingStaffPolicy();
    expect(p.view(as('SCHOOL_ADMIN'))).toBe(true);
    expect(p.view(as('TEACHER'))).toBe(true);
    expect(p.view(as('TEACHER', 'FINANCE'))).toBe(true);
    expect(p.view(as('FINANCE'))).toBe(false);
    expect(p.view(null)).toBe(false);
  });
});
