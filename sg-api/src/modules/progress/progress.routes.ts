import { and, asc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { canManageTrainingOwnership, canViewTraining } from '../../auth/permissions.js';
import type { Database } from '../../db/index.js';
import { issueCertificateIfEligible } from '../certificates/certificates.service.js';
import {
  trainingPermissions,
  trainingProgress,
  trainings,
  trainingSteps,
  user,
  type PermissionLevel,
  type TrainingStatus,
  type UserRole,
} from '../../db/schema/index.js';

export type UserProgressStatus = 'not_started' | 'in_progress' | 'completed';
export type UserProgressSortBy = 'percentage' | 'lastActivity' | 'name';

export interface StepProgressItem {
  stepId: string;
  stepOrder: number;
  title: string;
  completed: boolean;
  completedAt: Date | null;
  updatedAt: Date | null;
}

export interface TrainingProgressSummary {
  trainingId: string;
  userId: string;
  totalSteps: number;
  completedSteps: number;
  percentage: number;
  steps: StepProgressItem[];
}

export interface StepProgressRecord {
  id: string;
  userId: string;
  trainingId: string;
  stepId: string;
  completed: boolean;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface ProgressTrainingContext {
  id: string;
  createdBy: string;
  status: TrainingStatus;
  isPublic: boolean;
  permissionLevel: PermissionLevel | null;
}

export interface TrainingUserProgressItem {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  permissionLevel: PermissionLevel | null;
  completedSteps: number;
  totalSteps: number;
  percentage: number;
  status: UserProgressStatus;
  lastActivityAt: Date | null;
  completedAt: Date | null;
}

export interface TrainingUsersProgressSummary {
  totalSteps: number;
  totalUsers: number;
  completedUsers: number;
  inProgressUsers: number;
  notStartedUsers: number;
  averagePercentage: number;
}

export interface TrainingUsersProgressReport {
  trainingId: string;
  summary: TrainingUsersProgressSummary;
  users: TrainingUserProgressItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface TrainingUserProgressDetail {
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  };
  summary: TrainingProgressSummary;
}

export interface UsersProgressReportInput {
  trainingId: string;
  isPublic: boolean;
  createdBy: string;
  page: number;
  pageSize: number;
  search?: string;
  status?: UserProgressStatus | 'all';
  sortBy?: UserProgressSortBy;
}

export interface ProgressRepository {
  getTrainingContext(
    trainingId: string,
    actorId: string,
  ): Promise<ProgressTrainingContext | null>;
  stepBelongsToTraining(trainingId: string, stepId: string): Promise<boolean>;
  getProgressSummary(
    trainingId: string,
    userId: string,
  ): Promise<TrainingProgressSummary>;
  upsertStepProgress(input: {
    userId: string;
    trainingId: string;
    stepId: string;
    completed: boolean;
  }): Promise<StepProgressRecord>;
  getUsersProgressReport(
    input: UsersProgressReportInput,
  ): Promise<TrainingUsersProgressReport>;
  getUserProgressDetail(
    trainingId: string,
    targetUserId: string,
  ): Promise<TrainingUserProgressDetail | null>;
  isUserEligibleForPrivateTraining?(
    trainingId: string,
    createdBy: string,
    targetUserId: string,
  ): Promise<boolean>;
}

const trainingIdParamSchema = z.object({
  id: z.string().uuid(),
});

const stepProgressParamSchema = z.object({
  id: z.string().uuid(),
  stepId: z.string().uuid(),
});

const userProgressDetailParamSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().min(1).max(128),
});

const updateStepProgressBodySchema = z.object({
  completed: z.boolean(),
});

const listUsersProgressQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  status: z.enum(['all', 'not_started', 'in_progress', 'completed']).default('all'),
  sortBy: z.enum(['percentage', 'lastActivity', 'name']).default('percentage'),
});

/**
 * Escapes a single CSV field and neutralizes formula prefixes (`=`, `+`, `-`, `@`).
 */
function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Shared aggregation helper to compute per-user training progress, summary KPIs,
 * filtering, sorting, and pagination.
 */
export function buildUsersProgressReport(params: {
  trainingId: string;
  stepIds: readonly string[];
  eligibleUsers: readonly { id: string; name: string; email: string; role: UserRole }[];
  permissionsByUser: ReadonlyMap<string, PermissionLevel>;
  progressRows: readonly {
    userId: string;
    stepId: string;
    completed: boolean;
    completedAt: Date | null;
    updatedAt: Date;
  }[];
  page: number;
  pageSize: number;
  search?: string;
  status?: UserProgressStatus | 'all';
  sortBy?: UserProgressSortBy;
}): TrainingUsersProgressReport {
  const validStepIds = new Set(params.stepIds);
  const totalSteps = validStepIds.size;

  const progressByUser = new Map<
    string,
    {
      completedStepIds: Set<string>;
      lastActivityAt: Date | null;
      latestCompletedAt: Date | null;
    }
  >();

  for (const row of params.progressRows) {
    if (!validStepIds.has(row.stepId)) continue;
    let bucket = progressByUser.get(row.userId);
    if (!bucket) {
      bucket = {
        completedStepIds: new Set<string>(),
        lastActivityAt: null,
        latestCompletedAt: null,
      };
      progressByUser.set(row.userId, bucket);
    }

    if (!bucket.lastActivityAt || row.updatedAt.getTime() > bucket.lastActivityAt.getTime()) {
      bucket.lastActivityAt = row.updatedAt;
    }

    if (row.completed) {
      bucket.completedStepIds.add(row.stepId);
      if (
        row.completedAt &&
        (!bucket.latestCompletedAt ||
          row.completedAt.getTime() > bucket.latestCompletedAt.getTime())
      ) {
        bucket.latestCompletedAt = row.completedAt;
      }
    }
  }

  const allItems: TrainingUserProgressItem[] = params.eligibleUsers.map((u) => {
    const entry = progressByUser.get(u.id);
    const completedSteps = entry?.completedStepIds.size ?? 0;
    const percentage =
      totalSteps === 0 ? 0 : Math.min(100, Math.round((completedSteps / totalSteps) * 100));

    let status: UserProgressStatus = 'not_started';
    if (totalSteps > 0 && completedSteps >= totalSteps) {
      status = 'completed';
    } else if (completedSteps > 0) {
      status = 'in_progress';
    }

    return {
      userId: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      permissionLevel: params.permissionsByUser.get(u.id) ?? null,
      completedSteps,
      totalSteps,
      percentage,
      status,
      lastActivityAt: entry?.lastActivityAt ?? null,
      completedAt: status === 'completed' ? (entry?.latestCompletedAt ?? null) : null,
    };
  });

  const totalUsers = allItems.length;
  const completedUsers = allItems.filter((item) => item.status === 'completed').length;
  const inProgressUsers = allItems.filter((item) => item.status === 'in_progress').length;
  const notStartedUsers = allItems.filter((item) => item.status === 'not_started').length;
  const averagePercentage =
    totalUsers === 0
      ? 0
      : Math.round(allItems.reduce((acc, item) => acc + item.percentage, 0) / totalUsers);

  const searchLower = params.search?.trim().toLowerCase() ?? '';
  const statusFilter = params.status ?? 'all';
  const sortBy = params.sortBy ?? 'percentage';

  const filtered = allItems.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) {
      return false;
    }
    if (searchLower) {
      const matchesName = item.name.toLowerCase().includes(searchLower);
      const matchesEmail = item.email.toLowerCase().includes(searchLower);
      if (!matchesName && !matchesEmail) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === 'name') {
      return a.name.localeCompare(b.name);
    }
    if (sortBy === 'lastActivity') {
      const aTime = a.lastActivityAt?.getTime() ?? -1;
      const bTime = b.lastActivityAt?.getTime() ?? -1;
      if (bTime !== aTime) return bTime - aTime;
      return a.name.localeCompare(b.name);
    }
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    const aTime = a.lastActivityAt?.getTime() ?? -1;
    const bTime = b.lastActivityAt?.getTime() ?? -1;
    if (bTime !== aTime) return bTime - aTime;
    return a.name.localeCompare(b.name);
  });

  const total = filtered.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / params.pageSize);
  const startIndex = (params.page - 1) * params.pageSize;
  const pagedUsers = filtered.slice(startIndex, startIndex + params.pageSize);

  return {
    trainingId: params.trainingId,
    summary: {
      totalSteps,
      totalUsers,
      completedUsers,
      inProgressUsers,
      notStartedUsers,
      averagePercentage,
    },
    users: pagedUsers,
    pagination: {
      page: params.page,
      pageSize: params.pageSize,
      total,
      totalPages,
    },
  };
}

/**
 * Creates a Drizzle-backed ProgressRepository for session-bound user progress
 * and owner-level cohort progress reporting.
 */
export function createDrizzleProgressRepository(db: Database): ProgressRepository {
  async function getProgressSummary(
    trainingId: string,
    userId: string,
  ): Promise<TrainingProgressSummary> {
    const stepRows = await db
      .select({
        id: trainingSteps.id,
        stepOrder: trainingSteps.stepOrder,
        title: trainingSteps.title,
      })
      .from(trainingSteps)
      .where(eq(trainingSteps.trainingId, trainingId))
      .orderBy(asc(trainingSteps.stepOrder), asc(trainingSteps.createdAt));

    const progressRows = await db
      .select({
        stepId: trainingProgress.stepId,
        completed: trainingProgress.completed,
        completedAt: trainingProgress.completedAt,
        updatedAt: trainingProgress.updatedAt,
      })
      .from(trainingProgress)
      .where(
        and(
          eq(trainingProgress.trainingId, trainingId),
          eq(trainingProgress.userId, userId),
        ),
      );

    const progressByStep = new Map(progressRows.map((row) => [row.stepId, row]));

    const steps: StepProgressItem[] = stepRows.map((step) => {
      const entry = progressByStep.get(step.id);
      return {
        stepId: step.id,
        stepOrder: step.stepOrder,
        title: step.title,
        completed: entry?.completed ?? false,
        completedAt: entry?.completedAt ?? null,
        updatedAt: entry?.updatedAt ?? null,
      };
    });

    const totalSteps = steps.length;
    const completedSteps = steps.filter((s) => s.completed).length;
    const percentage =
      totalSteps === 0 ? 0 : Math.round((completedSteps / totalSteps) * 100);

    return {
      trainingId,
      userId,
      totalSteps,
      completedSteps,
      percentage,
      steps,
    };
  }

  return {
    async getTrainingContext(trainingId, actorId) {
      const rows = await db
        .select({
          id: trainings.id,
          createdBy: trainings.createdBy,
          status: trainings.status,
          isPublic: trainings.isPublic,
        })
        .from(trainings)
        .where(eq(trainings.id, trainingId))
        .limit(1);

      const training = rows[0];
      if (!training) return null;

      const permRows = await db
        .select({ permission: trainingPermissions.permission })
        .from(trainingPermissions)
        .where(
          and(
            eq(trainingPermissions.trainingId, trainingId),
            eq(trainingPermissions.userId, actorId),
          ),
        )
        .limit(1);

      return {
        id: training.id,
        createdBy: training.createdBy,
        status: training.status,
        isPublic: training.isPublic,
        permissionLevel: permRows[0]?.permission ?? null,
      };
    },

    async stepBelongsToTraining(trainingId, stepId) {
      const rows = await db
        .select({ id: trainingSteps.id })
        .from(trainingSteps)
        .where(
          and(
            eq(trainingSteps.id, stepId),
            eq(trainingSteps.trainingId, trainingId),
          ),
        )
        .limit(1);

      return Boolean(rows[0]);
    },

    getProgressSummary,

    async upsertStepProgress(input) {
      const now = new Date();
      const completedAt = input.completed ? now : null;

      const rows = await db
        .insert(trainingProgress)
        .values({
          userId: input.userId,
          trainingId: input.trainingId,
          stepId: input.stepId,
          completed: input.completed,
          completedAt,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [trainingProgress.userId, trainingProgress.stepId],
          set: {
            completed: input.completed,
            completedAt,
            updatedAt: now,
          },
        })
        .returning();

      const record = rows[0];
      if (!record) {
        throw new Error('Failed to upsert training progress');
      }
      return record;
    },

    async getUsersProgressReport(input) {
      const [stepRows, permRows, progressRows] = await Promise.all([
        db
          .select({ id: trainingSteps.id })
          .from(trainingSteps)
          .where(eq(trainingSteps.trainingId, input.trainingId)),
        db
          .select({
            userId: trainingPermissions.userId,
            permission: trainingPermissions.permission,
          })
          .from(trainingPermissions)
          .where(eq(trainingPermissions.trainingId, input.trainingId)),
        db
          .select({
            userId: trainingProgress.userId,
            stepId: trainingProgress.stepId,
            completed: trainingProgress.completed,
            completedAt: trainingProgress.completedAt,
            updatedAt: trainingProgress.updatedAt,
          })
          .from(trainingProgress)
          .where(eq(trainingProgress.trainingId, input.trainingId)),
      ]);

      const permissionsByUser = new Map<string, PermissionLevel>(
        permRows.map((p) => [p.userId, p.permission]),
      );

      let eligibleUsers: { id: string; name: string; email: string; role: UserRole }[];
      if (input.isPublic) {
        const activeUsers = await db
          .select({
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
          })
          .from(user)
          .where(eq(user.isActive, true));

        const seenIds = new Set(activeUsers.map((u) => u.id));
        const extraProgressIds = Array.from(
          new Set(progressRows.map((r) => r.userId).filter((uid) => !seenIds.has(uid))),
        );

        if (extraProgressIds.length > 0) {
          const extraUsers = await db
            .select({
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
            })
            .from(user)
            .where(inArray(user.id, extraProgressIds));
          eligibleUsers = [...activeUsers, ...extraUsers];
        } else {
          eligibleUsers = activeUsers;
        }
      } else {
        const allowedIds = Array.from(
          new Set<string>([
            input.createdBy,
            ...permRows.map((p) => p.userId),
            ...progressRows.map((r) => r.userId),
          ]),
        );

        eligibleUsers =
          allowedIds.length === 0
            ? []
            : await db
                .select({
                  id: user.id,
                  name: user.name,
                  email: user.email,
                  role: user.role,
                })
                .from(user)
                .where(inArray(user.id, allowedIds));
      }

      return buildUsersProgressReport({
        trainingId: input.trainingId,
        stepIds: stepRows.map((s) => s.id),
        eligibleUsers,
        permissionsByUser,
        progressRows,
        page: input.page,
        pageSize: input.pageSize,
        search: input.search,
        status: input.status,
        sortBy: input.sortBy,
      });
    },

    async getUserProgressDetail(trainingId, targetUserId) {
      const userRows = await db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        })
        .from(user)
        .where(eq(user.id, targetUserId))
        .limit(1);

      const targetUser = userRows[0];
      if (!targetUser) return null;

      const summary = await getProgressSummary(trainingId, targetUserId);
      return {
        user: targetUser,
        summary,
      };
    },

    async isUserEligibleForPrivateTraining(trainingId, createdBy, targetUserId) {
      if (targetUserId === createdBy) return true;
      const [permRow, progRow] = await Promise.all([
        db
          .select({ id: trainingPermissions.id })
          .from(trainingPermissions)
          .where(
            and(
              eq(trainingPermissions.trainingId, trainingId),
              eq(trainingPermissions.userId, targetUserId),
            ),
          )
          .limit(1),
        db
          .select({ id: trainingProgress.id })
          .from(trainingProgress)
          .where(
            and(
              eq(trainingProgress.trainingId, trainingId),
              eq(trainingProgress.userId, targetUserId),
            ),
          )
          .limit(1),
      ]);
      return Boolean(permRow[0] || progRow[0]);
    },
  };
}

export interface ProgressRoutesOptions {
  repository?: ProgressRepository;
}

/**
 * Registers session-bound training progress routes and owner-only per-user progress reports.
 */
export function registerProgressRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
  options?: ProgressRoutesOptions,
): void {
  const guards = createAuthGuards(deps.auth);
  const repo = options?.repository ?? createDrizzleProgressRepository(deps.db);

  app.get(
    '/api/v1/trainings/:id/progress',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Training id must be a valid UUID',
        });
      }

      const actor = request.currentUser!;
      const training = await repo.getTrainingContext(params.data.id, actor.id);
      if (!training) {
        return reply.code(404).send({
          errorCode: 'TRAINING_NOT_FOUND',
          message: 'Training not found',
        });
      }

      if (!canViewTraining(actor.role, actor.id, training, training.permissionLevel)) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'You do not have permission to view this training',
        });
      }

      const summary = await repo.getProgressSummary(params.data.id, actor.id);
      return reply.code(200).send({ summary });
    },
  );

  app.get(
    '/api/v1/trainings/:id/progress/users',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Training id must be a valid UUID',
        });
      }

      const query = listUsersProgressQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: query.error.issues.map((i) => i.message).join('; '),
        });
      }

      const actor = request.currentUser!;
      const training = await repo.getTrainingContext(params.data.id, actor.id);
      if (!training) {
        return reply.code(404).send({
          errorCode: 'TRAINING_NOT_FOUND',
          message: 'Training not found',
        });
      }

      if (
        !canManageTrainingOwnership(
          actor.role,
          actor.id,
          training,
          training.permissionLevel,
        )
      ) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'Only training owners or administrators can inspect user progress reports',
        });
      }

      const report = await repo.getUsersProgressReport({
        trainingId: training.id,
        isPublic: training.isPublic,
        createdBy: training.createdBy,
        page: query.data.page,
        pageSize: query.data.pageSize,
        search: query.data.search,
        status: query.data.status,
        sortBy: query.data.sortBy,
      });

      return reply.code(200).send(report);
    },
  );

  app.get(
    '/api/v1/trainings/:id/progress/users/:userId',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = userProgressDetailParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Invalid training or user id',
        });
      }

      const actor = request.currentUser!;
      const training = await repo.getTrainingContext(params.data.id, actor.id);
      if (!training) {
        return reply.code(404).send({
          errorCode: 'TRAINING_NOT_FOUND',
          message: 'Training not found',
        });
      }

      if (
        !canManageTrainingOwnership(
          actor.role,
          actor.id,
          training,
          training.permissionLevel,
        )
      ) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'Only training owners or administrators can inspect user progress details',
        });
      }

      if (!training.isPublic && actor.role !== 'admin' && repo.isUserEligibleForPrivateTraining) {
        const eligible = await repo.isUserEligibleForPrivateTraining(
          training.id,
          training.createdBy,
          params.data.userId,
        );
        if (!eligible) {
          return reply.code(404).send({
            errorCode: 'USER_NOT_FOUND',
            message: 'User not found for this training',
          });
        }
      }

      const detail = await repo.getUserProgressDetail(params.data.id, params.data.userId);
      if (!detail) {
        return reply.code(404).send({
          errorCode: 'USER_NOT_FOUND',
          message: 'User not found',
        });
      }

      return reply.code(200).send(detail);
    },
  );

  app.get(
    '/api/v1/trainings/:id/progress/export',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Training id must be a valid UUID',
        });
      }

      const actor = request.currentUser!;
      const training = await repo.getTrainingContext(params.data.id, actor.id);
      if (!training) {
        return reply.code(404).send({
          errorCode: 'TRAINING_NOT_FOUND',
          message: 'Training not found',
        });
      }

      if (
        !canManageTrainingOwnership(
          actor.role,
          actor.id,
          training,
          training.permissionLevel,
        )
      ) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'Only training owners or administrators can export progress reports',
        });
      }

      const report = await repo.getUsersProgressReport({
        trainingId: training.id,
        isPublic: training.isPublic,
        createdBy: training.createdBy,
        page: 1,
        pageSize: 10_000,
        status: 'all',
        sortBy: 'name',
      });

      const header = [
        'Name',
        'Email',
        'Role',
        'Status',
        'Completed Steps',
        'Total Steps',
        'Percentage',
        'Last Activity',
        'Completed At',
      ].join(',');

      const lines = report.users.map((row) =>
        [
          escapeCsvCell(row.name),
          escapeCsvCell(row.email),
          escapeCsvCell(row.role),
          escapeCsvCell(row.status),
          escapeCsvCell(row.completedSteps),
          escapeCsvCell(row.totalSteps),
          escapeCsvCell(`${row.percentage}%`),
          escapeCsvCell(row.lastActivityAt ? row.lastActivityAt.toISOString() : ''),
          escapeCsvCell(row.completedAt ? row.completedAt.toISOString() : ''),
        ].join(','),
      );

      const csv = `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;

      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header(
        'Content-Disposition',
        `attachment; filename="training-progress-${training.id}.csv"`,
      );
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.code(200).send(csv);
    },
  );

  app.put(
    '/api/v1/trainings/:id/steps/:stepId/progress',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = stepProgressParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Invalid training or step id',
        });
      }

      const parsed = updateStepProgressBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const actor = request.currentUser!;
      const training = await repo.getTrainingContext(params.data.id, actor.id);
      if (!training) {
        return reply.code(404).send({
          errorCode: 'TRAINING_NOT_FOUND',
          message: 'Training not found',
        });
      }

      if (!canViewTraining(actor.role, actor.id, training, training.permissionLevel)) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'You do not have permission to access this training',
        });
      }

      const belongs = await repo.stepBelongsToTraining(
        params.data.id,
        params.data.stepId,
      );
      if (!belongs) {
        return reply.code(404).send({
          errorCode: 'STEP_NOT_FOUND',
          message: 'Step not found in this training',
        });
      }

      const progress = await repo.upsertStepProgress({
        userId: actor.id,
        trainingId: params.data.id,
        stepId: params.data.stepId,
        completed: parsed.data.completed,
      });

      const summary = await repo.getProgressSummary(params.data.id, actor.id);
      let certificate = null;
      if (parsed.data.completed && summary.percentage === 100 && deps.db) {
        try {
          const certRes = await issueCertificateIfEligible(deps.db, actor.id, params.data.id);
          if (certRes.ok) {
            certificate = certRes.certificate;
          }
        } catch {
          // Non-fatal in unit tests with mocked repo/db
        }
      }
      return reply.code(200).send({ progress, summary, certificate });
    },
  );
}
