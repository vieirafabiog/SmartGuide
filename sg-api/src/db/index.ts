import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema/index.js';

export type Database = NodePgDatabase<typeof schema>;

export interface DbContext {
  pool: pg.Pool;
  db: Database;
}

export interface DbConnectionParams {
  DATABASE_URL: string;
  POSTGRES_HOST?: string;
  POSTGRES_PORT?: number;
  POSTGRES_USER?: string;
  POSTGRES_PASSWORD?: string;
  POSTGRES_DB?: string;
}

const POOL_DEFAULTS = {
  max: 15,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
} as const;

function shouldUseDiscreteCredentials(params: DbConnectionParams): boolean {
  if (!params.POSTGRES_PASSWORD || params.POSTGRES_PASSWORD.length === 0) {
    return false;
  }

  const host = params.POSTGRES_HOST?.trim();
  if (!host) {
    return false;
  }

  if (host === 'postgres') {
    return true;
  }

  try {
    const parsed = new URL(params.DATABASE_URL);
    return parsed.hostname === host;
  } catch {
    // Unencoded special characters like `#` in passwords can break URL parsing;
    // discrete pg.Pool fields handle arbitrary characters safely.
    return true;
  }
}

/**
 * Resolves `pg.PoolConfig` from either a raw `DATABASE_URL` string or structured
 * environment parameters, avoiding URL-parser failures on passwords containing `@` or `#`.
 */
export function resolvePgPoolConfig(input: string | DbConnectionParams): pg.PoolConfig {
  if (typeof input === 'string') {
    return {
      connectionString: input,
      ...POOL_DEFAULTS,
    };
  }

  if (shouldUseDiscreteCredentials(input)) {
    return {
      host: input.POSTGRES_HOST,
      port: input.POSTGRES_PORT ?? 5432,
      user: input.POSTGRES_USER ?? 'smart_guide',
      password: input.POSTGRES_PASSWORD,
      database: input.POSTGRES_DB ?? 'smart_guide',
      ...POOL_DEFAULTS,
    };
  }

  return {
    connectionString: input.DATABASE_URL,
    ...POOL_DEFAULTS,
  };
}

/**
 * Creates a configured PostgreSQL connection pool.
 */
export function createPgPool(input: string | DbConnectionParams): pg.Pool {
  return new pg.Pool(resolvePgPoolConfig(input));
}

/**
 * Creates a Drizzle ORM client bound to the sg-api schema.
 */
export function createDb(pool: pg.Pool): Database {
  return drizzle(pool, { schema });
}

/**
 * Creates both the PostgreSQL pool and Drizzle client.
 */
export function createDbContext(input: string | DbConnectionParams): DbContext {
  const pool = createPgPool(input);
  const db = createDb(pool);
  return { pool, db };
}

/**
 * Verifies live PostgreSQL connectivity via a lightweight SELECT 1 query.
 */
export async function checkDatabaseHealth(pool: pg.Pool): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
