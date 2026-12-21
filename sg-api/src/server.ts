import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { AuthInstance } from './auth/auth.js';
import { registerBetterAuthRoutes } from './auth/fastify-plugin.js';
import { registerMobileOAuthRoutes } from './auth/mobile-oauth.js';
import type { AppEnv } from './config/env.js';
import { checkDatabaseHealth, type Database } from './db/index.js';
import { registerApiKeyRoutes } from './modules/api-keys/api-keys.routes.js';
import { registerAnalyticsAndSearchRoutes } from './modules/analytics/analytics.routes.js';
import { registerAssignmentRoutes } from './modules/assignments/assignments.routes.js';
import { registerAttachmentRoutes } from './modules/attachments/attachments.routes.js';
import { registerCategoryRoutes } from './modules/categories/categories.routes.js';
import { registerCertificateRoutes } from './modules/certificates/certificates.routes.js';
import { registerCommentRoutes } from './modules/comments/comments.routes.js';
import { registerGroupRoutes } from './modules/groups/groups.routes.js';
import { registerInstanceRoutes } from './modules/instance/instance.routes.js';
import { registerExternalApiRoutes } from './modules/integrations/external-api.routes.js';
import { registerAiRoutes } from './modules/ai/ai.routes.js';
import { registerLearningPathRoutes } from './modules/learning-paths/learning-paths.routes.js';
import { registerMediaRoutes } from './modules/media/media.routes.js';
import { registerNotificationAndAuthExtraRoutes } from './modules/notifications/notifications.routes.js';
import { registerPackageAndComplianceRoutes } from './modules/packages/sg-package.routes.js';
import { registerPermissionRoutes } from './modules/permissions/permissions.routes.js';
import { registerProgressRoutes } from './modules/progress/progress.routes.js';
import { registerQuestionRoutes } from './modules/questions/questions.routes.js';
import { registerQuizRoutes } from './modules/quizzes/quizzes.routes.js';
import { registerReviewRoutes } from './modules/reviews/reviews.routes.js';
import { registerStepsRoutes } from './modules/steps/steps.routes.js';
import { registerTrainingRoutes } from './modules/trainings/trainings.routes.js';
import { registerUsersRoutes } from './modules/users/users.routes.js';
import { registerWebhookRoutes } from './modules/webhooks/webhooks.routes.js';
import type { StorageConnector } from './storage/index.js';

export interface RateLimitProfile {
  globalMax?: number;
  authMax?: number;
  extMax?: number;
  timeWindow?: string | number;
}

export interface ServerDependencies {
  env: AppEnv;
  db: Database;
  pool: pg.Pool;
  auth: AuthInstance;
  storage: StorageConnector;
  checkDbHealth?: (pool: pg.Pool) => Promise<boolean>;
  rateLimits?: RateLimitProfile;
  logger?: boolean;
}

/**
 * Builds and configures the Fastify server with Helmet, strict CORS,
 * tiered per-route rate limiting, self-hosted Swagger UI (`/docs`),
 * `/health` diagnostics, Better Auth, and all domain API routes.
 */
export async function buildServer(deps: ServerDependencies): Promise<FastifyInstance> {
  const { env, db, pool, auth, storage } = deps;
  const checkDb = deps.checkDbHealth ?? checkDatabaseHealth;
  const allowedOrigins = new Set(env.CORS_ORIGINS);

  const app = Fastify({
    logger: deps.logger ?? env.NODE_ENV !== 'test',
    trustProxy: true,
  });

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, 'Unhandled API error');
    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number' &&
      (error as { statusCode: number }).statusCode >= 400 &&
      (error as { statusCode: number }).statusCode < 500
        ? (error as { statusCode: number }).statusCode
        : 500;
    if (statusCode >= 500) {
      return reply.code(500).send({
        errorCode: 'INTERNAL_ERROR',
        message: 'Erro interno no servidor. Tente novamente.',
      });
    }
    return reply.code(statusCode).send({
      errorCode: 'INVALID_REQUEST',
      message: error instanceof Error && error.message ? error.message : 'Requisição inválida',
    });
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'", 'https:', 'wss:'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        frameSrc: ["'self'", 'https://www.youtube.com', 'https://player.vimeo.com'],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'", ...env.CORS_ORIGINS],
      },
    },
    frameguard: { action: 'sameorigin' },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  await app.register(cors, {
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      callback(null, allowedOrigins.has(origin));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'Range'],
    exposedHeaders: [
      'Content-Range',
      'Accept-Ranges',
      'Content-Length',
      'Content-Disposition',
    ],
  });

  const maxUploadBytes =
    Math.max(
      env.STORAGE_MAX_IMAGE_MB,
      env.STORAGE_MAX_VIDEO_MB,
      env.STORAGE_MAX_DOCUMENT_MB,
    ) *
    1024 *
    1024;
  await app.register(multipart, {
    limits: {
      fileSize: maxUploadBytes,
      files: 1,
    },
  });

  const timeWindow = deps.rateLimits?.timeWindow ?? '1 minute';
  const globalMax = deps.rateLimits?.globalMax ?? 300;
  const authMax = deps.rateLimits?.authMax ?? 30;
  const extMax = deps.rateLimits?.extMax ?? 60;

  // Register before @fastify/rate-limit so its onRoute hook sees per-route limits.
  app.addHook('onRoute', (routeOptions) => {
    const url = routeOptions.url;
    if (url === '/health' || url.startsWith('/docs')) {
      routeOptions.config = {
        ...routeOptions.config,
        rateLimit: false,
      };
      return;
    }

    if (
      url.startsWith('/api/auth/') ||
      url.startsWith('/api/v1/auth/') ||
      url.startsWith('/api/v1/certificates/verify/')
    ) {
      routeOptions.config = {
        ...routeOptions.config,
        rateLimit: {
          max: authMax,
          timeWindow,
        },
      };
      return;
    }

    if (url.startsWith('/api/v1/ext/')) {
      routeOptions.config = {
        ...routeOptions.config,
        rateLimit: {
          max: extMax,
          timeWindow,
        },
      };
    }
  });

  await app.register(rateLimit, {
    global: true,
    max: globalMax,
    timeWindow,
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: `${env.INSTANCE_NAME} API`,
        description:
          'Smart Guide open-source REST API for interactive trainings, steps, media, permissions, and integrations.',
        version: '1.0.0',
      },
      components: {
        securitySchemes: {
          BearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
          ApiKeyAuth: {
            type: 'apiKey',
            in: 'header',
            name: 'x-api-key',
          },
        },
      },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: false,
    },
  });

  app.get('/health', async (_request, reply) => {
    const [postgresHealthy, storageHealthy] = await Promise.all([
      checkDb(pool).catch(() => false),
      storage.healthcheck().catch(() => false),
    ]);

    const healthy = postgresHealthy && storageHealthy;
    return reply.code(healthy ? 200 : 503).send({
      status: healthy ? 'ok' : 'degraded',
      checks: {
        postgres: postgresHealthy ? 'up' : 'down',
        storage: storageHealthy ? 'up' : 'down',
      },
      timestamp: new Date().toISOString(),
    });
  });

  registerBetterAuthRoutes(app, auth, { db, env });
  registerMobileOAuthRoutes(app, auth, env);
  registerInstanceRoutes(app, { db, auth, env });
  registerCategoryRoutes(app, { db, auth });
  registerUsersRoutes(app, { db, auth });
  registerApiKeyRoutes(app, { db, auth });
  registerMediaRoutes(app, { auth, storage, env, db });
  registerTrainingRoutes(app, { db, auth, storage });
  registerStepsRoutes(app, { db, auth, storage });
  registerAttachmentRoutes(app, { db, auth, storage });
  registerPermissionRoutes(app, { db, auth });
  registerProgressRoutes(app, { db, auth });
  registerCommentRoutes(app, { db, auth });
  registerQuestionRoutes(app, { db, auth });
  registerReviewRoutes(app, { db, auth });
  registerGroupRoutes(app, { db, auth });
  registerAssignmentRoutes(app, { db, auth });
  registerQuizRoutes(app, { db, auth });
  registerCertificateRoutes(app, { db, auth });
  registerLearningPathRoutes(app, { db, auth });
  registerNotificationAndAuthExtraRoutes(app, { db, auth });
  registerAnalyticsAndSearchRoutes(app, { db, auth });
  registerWebhookRoutes(app, { db, auth });
  registerPackageAndComplianceRoutes(app, { db, auth, storage });
  registerExternalApiRoutes(app, { db });
  registerAiRoutes(app, { db, auth, env });

  // Serve built sg-web SPA on the exact same port when available
  const candidateWebDirs = [
    env.WEB_DIST_DIR ? resolve(env.WEB_DIST_DIR) : null,
    resolve(process.cwd(), 'web-dist'),
    resolve(process.cwd(), '..', 'sg-web', 'dist'),
  ].filter((d): d is string => Boolean(d));

  const webRoot = candidateWebDirs.find((dir) => existsSync(resolve(dir, 'index.html')));
  if (webRoot && env.NODE_ENV !== 'test') {
    await app.register(fastifyStatic, {
      root: webRoot,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      const url = request.url || '';
      if (
        request.method === 'GET' &&
        !url.startsWith('/api/') &&
        !url.startsWith('/docs') &&
        url !== '/health'
      ) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({
        errorCode: 'NOT_FOUND',
        message: 'Route not found',
      });
    });
  }

  return app;
}
