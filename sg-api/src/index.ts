import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createAuth } from './auth/auth.js';
import { loadEnv } from './config/env.js';
import { createDbContext } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { ensureVapidConfig } from './modules/notifications/push.service.js';
import { reindexAllKnowledge } from './modules/ai/rls-rag.service.js';
import { buildServer } from './server.js';
import { createStorageConnector } from './storage/index.js';

export interface RuntimeInfo {
  readonly service: 'sg-api';
  readonly nodeVersion: string;
}

/**
 * Returns basic runtime metadata for sg-api.
 */
export function getRuntimeInfo(): RuntimeInfo {
  return {
    service: 'sg-api',
    nodeVersion: process.version,
  };
}

/**
 * Bootstraps environment, PostgreSQL migrations & idempotent seed,
 * storage connector, and Fastify HTTP server.
 */
export async function startServer(): Promise<void> {
  const env = loadEnv();
  const { pool, db } = createDbContext({
    DATABASE_URL: env.DATABASE_URL,
    POSTGRES_HOST: env.POSTGRES_HOST,
    POSTGRES_PORT: env.POSTGRES_PORT,
    POSTGRES_USER: env.POSTGRES_USER,
    POSTGRES_PASSWORD: env.POSTGRES_PASSWORD,
    POSTGRES_DB: env.POSTGRES_DB,
  });

  await runMigrations(pool);
  await seedDatabase(db, env);
  await ensureVapidConfig(db).catch(() => undefined);
  void reindexAllKnowledge(db).catch(() => undefined);

  const storage = createStorageConnector(env);
  const auth = createAuth(db, env);

  const app = await buildServer({ env, db, pool, auth, storage });

  await app.listen({
    host: '0.0.0.0',
    port: env.API_PORT,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info(`Received ${signal}; shutting down sg-api`);
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

const isDirectEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectEntrypoint) {
  startServer().catch((err) => {
    console.error('Failed to start sg-api:', err);
    process.exit(1);
  });
}
