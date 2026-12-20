import type { AuthUser } from '../auth/auth.types.js';

export const isAdmin = (user: AuthUser) => user.roles.includes('SCHOOL_ADMIN');

/** Who teaches a subject in a section, and who the section's class teacher is. */
export interface SheetPeople {
  teacherId: string | null;
  classTeacherId: string | null;
}

/**
 * Enters marks: the subject teacher; the class teacher when the subject has no teacher;
 * an admin always.
 */
export function canEnter(user: AuthUser, p: SheetPeople): boolean {
  return isAdmin(user) || p.teacherId === user.id || (!p.teacherId && p.classTeacherId === user.id);
}

/** Approves or sends back: the class teacher of the section, or an admin. */
export function canReview(user: AuthUser, p: Pick<SheetPeople, 'classTeacherId'>): boolean {
  return isAdmin(user) || p.classTeacherId === user.id;
}

/** Edits the exam itself: admins; the teacher who set a class test. */
export function canManageExam(user: AuthUser, exam: { kind: string; createdById: string | null }): boolean {
  return isAdmin(user) || (exam.kind === 'CLASS_TEST' && exam.createdById === user.id);
}

export const sectionName = (c: { section: string; grade: { name: string } }) => `${c.grade.name}-${c.section}`;
