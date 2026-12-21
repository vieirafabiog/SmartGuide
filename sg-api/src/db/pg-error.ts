/**
 * Extracts the PostgreSQL error code from both direct `pg` errors and
 * Drizzle ORM wrapped `DrizzleQueryError` instances (`err.cause.code`).
 */
export function getPgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  if (typeof e.code === 'string') return e.code;
  if (e.cause && typeof e.cause === 'object' && typeof e.cause.code === 'string') {
    return e.cause.code;
  }
  return undefined;
}

export function isPgUniqueViolation(err: unknown): boolean {
  return getPgErrorCode(err) === '23505';
}

export function isPgForeignKeyViolation(err: unknown): boolean {
  return getPgErrorCode(err) === '23503';
}
