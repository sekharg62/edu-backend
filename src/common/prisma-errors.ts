import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

/** True when a write broke a unique constraint (Prisma P2002). */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** True when an update/delete found no row (Prisma P2025). */
export function isNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}

/** True when a write or delete broke a foreign key (Prisma P2003), e.g. deleting a row that is still in use. */
export function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}

/**
 * Runs a write and turns database refusals into clear 409s:
 * `unique` for a duplicate, `inUse` for a row other rows still point to.
 */
export async function withFriendlyErrors<T>(
  op: () => Promise<T>,
  messages: { unique?: string; inUse?: string },
): Promise<T> {
  try {
    return await op();
  } catch (error) {
    if (messages.unique && isUniqueViolation(error)) throw new ConflictException(messages.unique);
    if (messages.inUse && isForeignKeyViolation(error)) throw new ConflictException(messages.inUse);
    throw error;
  }
}
