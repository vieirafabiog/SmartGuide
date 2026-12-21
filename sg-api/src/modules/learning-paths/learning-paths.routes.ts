import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { isPgForeignKeyViolation } from '../../db/pg-error.js';
import type { Database } from '../../db/index.js';
import {
  learningPathItems,
  learningPaths,
  TRAINING_STATUSES,
  trainingProgress,
  trainings,
  trainingSteps,
} from '../../db/schema/index.js';

const pathIdParamSchema = z.object({ id: z.string().uuid() });

const upsertPathSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().default(''),
  status: z.enum(TRAINING_STATUSES).optional().default('published'),
  isPublic: z.boolean().optional().default(true),
  enforceOrder: z.boolean().optional().default(true),
  estimatedMinutes: z.number().int().min(1).max(10000).nullable().optional(),
  trainingIds: z.array(z.string().uuid()).min(1).max(50),
});

export function registerLearningPathRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  async function computePathProgress(pathIds: string[], userId: string) {
    if (pathIds.length === 0) return new Map<string, { items: any[]; completedItems: number; totalItems: number; progressPercent: number }>();

    const items = await deps.db
      .select({
        id: learningPathItems.id,
        pathId: learningPathItems.pathId,
        trainingId: learningPathItems.trainingId,
        itemOrder: learningPathItems.itemOrder,
        isRequired: learningPathItems.isRequired,
        trainingTitle: trainings.title,
        trainingStatus: trainings.status,
        estimatedMinutes: trainings.estimatedMinutes,
      })
      .from(learningPathItems)
      .innerJoin(trainings, eq(learningPathItems.trainingId, trainings.id))
      .where(inArray(learningPathItems.pathId, pathIds))
      .orderBy(asc(learningPathItems.itemOrder));

    const trainingIds = Array.from(new Set(items.map((i) => i.trainingId)));
    const stepsRows =
      trainingIds.length > 0
        ? await deps.db
            .select({ trainingId: trainingSteps.trainingId })
            .from(trainingSteps)
            .where(inArray(trainingSteps.trainingId, trainingIds))
        : [];
    const totalStepsMap = new Map<string, number>();
    for (const s of stepsRows) {
      totalStepsMap.set(s.trainingId, (totalStepsMap.get(s.trainingId) ?? 0) + 1);
    }

    const doneRows =
      trainingIds.length > 0
        ? await deps.db
            .select({ trainingId: trainingProgress.trainingId })
            .from(trainingProgress)
            .where(
              and(
                eq(trainingProgress.userId, userId),
                eq(trainingProgress.completed, true),
                inArray(trainingProgress.trainingId, trainingIds),
              ),
            )
        : [];
    const doneStepsMap = new Map<string, number>();
    for (const d of doneRows) {
      doneStepsMap.set(d.trainingId, (doneStepsMap.get(d.trainingId) ?? 0) + 1);
    }

    const grouped = new Map<string, typeof items>();
    for (const it of items) {
      const list = grouped.get(it.pathId) ?? [];
      list.push(it);
      grouped.set(it.pathId, list);
    }

    const result = new Map<
      string,
      { items: any[]; completedItems: number; totalItems: number; progressPercent: number }
    >();

    for (const pid of pathIds) {
      const list = grouped.get(pid) ?? [];
      let prevCompleted = true;
      let completedItems = 0;

      const enriched = list.map((it) => {
        const totalSteps = totalStepsMap.get(it.trainingId) ?? 0;
        const completedSteps = Math.min(doneStepsMap.get(it.trainingId) ?? 0, totalSteps);
        const progressPercent =
          totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
        const isCompleted = totalSteps > 0 && completedSteps >= totalSteps;
        const isUnlocked = prevCompleted;
        if (isCompleted) completedItems += 1;
        if (it.isRequired && !isCompleted) prevCompleted = false;

        return {
          ...it,
          totalSteps,
          completedSteps,
          progressPercent,
          isCompleted,
          isUnlocked,
        };
      });

      const totalItems = enriched.length;
      const progressPercent =
        totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

      result.set(pid, { items: enriched, completedItems, totalItems, progressPercent });
    }

    return result;
  }

  app.get(
    '/api/v1/learning-paths',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const actor = request.currentUser!;
      const rows = await deps.db
        .select()
        .from(learningPaths)
        .orderBy(desc(learningPaths.updatedAt));

      const visible =
        actor.role === 'admin'
          ? rows
          : actor.role === 'creator'
            ? rows.filter((p) => p.createdBy === actor.id || (p.status === 'published' && p.isPublic))
            : rows.filter((p) => p.status === 'published' && p.isPublic);

      const progressMap = await computePathProgress(
        visible.map((p) => p.id),
        actor.id,
      );

      return reply.code(200).send({
        paths: visible.map((p) => {
          const prog = progressMap.get(p.id) ?? {
            items: [],
            completedItems: 0,
            totalItems: 0,
            progressPercent: 0,
          };
          return {
            ...p,
            totalItems: prog.totalItems,
            completedItems: prog.completedItems,
            progressPercent: prog.progressPercent,
            items: prog.items,
          };
        }),
      });
    },
  );

  app.get(
    '/api/v1/learning-paths/:id',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = pathIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      }
      const [pathRow] = await deps.db
        .select()
        .from(learningPaths)
        .where(eq(learningPaths.id, params.data.id))
        .limit(1);

      if (!pathRow) {
        return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Learning path not found' });
      }
      const actor = request.currentUser!;
      const canSee =
        actor.role === 'admin' ||
        pathRow.createdBy === actor.id ||
        (pathRow.status === 'published' && pathRow.isPublic);
      if (!canSee) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const progressMap = await computePathProgress([pathRow.id], request.currentUser!.id);
      const prog = progressMap.get(pathRow.id) ?? {
        items: [],
        completedItems: 0,
        totalItems: 0,
        progressPercent: 0,
      };

      return reply.code(200).send({
        path: {
          ...pathRow,
          ...prog,
          items: prog.items.map((it) => ({
            ...it,
            isUnlocked: pathRow.enforceOrder ? it.isUnlocked : true,
          })),
        },
      });
    },
  );

  app.post(
    '/api/v1/learning-paths',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = upsertPathSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
      }
      const data = parsed.data;
      try {
        const created = await deps.db.transaction(async (tx) => {
          const [p] = await tx
            .insert(learningPaths)
            .values({
              title: data.title,
              description: data.description,
              status: data.status,
              isPublic: data.isPublic,
              enforceOrder: data.enforceOrder,
              estimatedMinutes: data.estimatedMinutes ?? null,
              createdBy: request.currentUser!.id,
            })
            .returning();

          const uniqueTrainingIds = Array.from(new Set(data.trainingIds));
          await tx.insert(learningPathItems).values(
            uniqueTrainingIds.map((tid, idx) => ({
              pathId: p!.id,
              trainingId: tid,
              itemOrder: idx,
              isRequired: true,
            })),
          );
          return p!;
        });
        return reply.code(201).send({ path: created });
      } catch (err) {
        if (isPgForeignKeyViolation(err)) {
          return reply.code(400).send({ errorCode: 'INVALID_TRAINING', message: 'One or more training IDs do not exist' });
        }
        throw err;
      }
    },
  );

  app.put(
    '/api/v1/learning-paths/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = pathIdParamSchema.safeParse(request.params);
      const body = upsertPathSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
      }
      const [existing] = await deps.db
        .select({ id: learningPaths.id, createdBy: learningPaths.createdBy })
        .from(learningPaths)
        .where(eq(learningPaths.id, params.data.id))
        .limit(1);
      if (!existing) {
        return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });
      }
      const actor = request.currentUser!;
      if (actor.role !== 'admin' && existing.createdBy !== actor.id) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const data = body.data;
      try {
        const updated = await deps.db.transaction(async (tx) => {
          const [p] = await tx
            .update(learningPaths)
            .set({
              title: data.title,
              description: data.description,
              status: data.status,
              isPublic: data.isPublic,
              enforceOrder: data.enforceOrder,
              estimatedMinutes: data.estimatedMinutes ?? null,
              updatedAt: new Date(),
            })
            .where(eq(learningPaths.id, params.data.id))
            .returning();
          if (!p) return null;

          await tx.delete(learningPathItems).where(eq(learningPathItems.pathId, p.id));
          const uniqueTrainingIds = Array.from(new Set(data.trainingIds));
          await tx.insert(learningPathItems).values(
            uniqueTrainingIds.map((tid, idx) => ({
              pathId: p.id,
              trainingId: tid,
              itemOrder: idx,
              isRequired: true,
            })),
          );
          return p;
        });
        return reply.code(200).send({ path: updated });
      } catch (err) {
        if (isPgForeignKeyViolation(err)) {
          return reply.code(400).send({ errorCode: 'INVALID_TRAINING', message: 'One or more training IDs do not exist' });
        }
        throw err;
      }
    },
  );

  app.delete(
    '/api/v1/learning-paths/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = pathIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid ID' });
      }
      const [existing] = await deps.db
        .select({ id: learningPaths.id, createdBy: learningPaths.createdBy })
        .from(learningPaths)
        .where(eq(learningPaths.id, params.data.id))
        .limit(1);
      if (!existing) {
        return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Not found' });
      }
      const actor = request.currentUser!;
      if (actor.role !== 'admin' && existing.createdBy !== actor.id) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      await deps.db.delete(learningPaths).where(eq(learningPaths.id, params.data.id));
      return reply.code(204).send();
    },
  );
}
