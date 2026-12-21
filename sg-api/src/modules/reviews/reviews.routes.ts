import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { canManageTrainingOwnership, canViewTraining } from '../../auth/permissions.js';
import type { Database } from '../../db/index.js';
import {
  trainingPermissions,
  trainingReviews,
  trainings,
  user,
  type PermissionLevel,
  type TrainingStatus,
} from '../../db/schema/index.js';

export interface TrainingReviewRecord {
  id: string;
  trainingId: string;
  userId: string;
  rating: number;
  comment: string;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
  author: {
    id: string;
    name: string;
    image: string | null;
  };
}

export interface TrainingReviewsSummary {
  ratingAverage: number;
  ratingCount: number;
}

export interface ReviewTrainingContext {
  id: string;
  createdBy: string;
  status: TrainingStatus;
  isPublic: boolean;
  permissionLevel: PermissionLevel | null;
}

export interface ReviewsRepository {
  getTrainingContext(
    trainingId: string,
    actorId: string,
  ): Promise<ReviewTrainingContext | null>;
  listReviewsForTraining(trainingId: string): Promise<TrainingReviewRecord[]>;
  upsertReview(input: {
    trainingId: string;
    userId: string;
    rating: number;
    comment: string;
    isPublic: boolean;
  }): Promise<TrainingReviewRecord>;
  deleteReviewByUser(trainingId: string, userId: string): Promise<boolean>;
}

const trainingIdParamSchema = z.object({
  id: z.string().uuid(),
});

const upsertReviewBodySchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(4000).optional(),
  isPublic: z.boolean().optional(),
});

export function summarizeReviews(
  allReviews: readonly TrainingReviewRecord[],
  actorId: string,
  isTrainingOwner: boolean,
): {
  summary: TrainingReviewsSummary;
  myReview: TrainingReviewRecord | null;
  reviews: TrainingReviewRecord[];
} {
  const ratingCount = allReviews.length;
  const ratingSum = allReviews.reduce((acc, r) => acc + r.rating, 0);
  const ratingAverage = ratingCount === 0 ? 0 : Math.round((ratingSum / ratingCount) * 10) / 10;

  const myReview = allReviews.find((r) => r.userId === actorId) ?? null;
  const visibleReviews = allReviews.filter(
    (r) => r.isPublic || isTrainingOwner || r.userId === actorId,
  );

  return {
    summary: { ratingAverage, ratingCount },
    myReview,
    reviews: visibleReviews,
  };
}

export function createDrizzleReviewsRepository(db: Database): ReviewsRepository {
  async function selectAllReviews(trainingId: string): Promise<TrainingReviewRecord[]> {
    const rows = await db
      .select({
        id: trainingReviews.id,
        trainingId: trainingReviews.trainingId,
        userId: trainingReviews.userId,
        rating: trainingReviews.rating,
        comment: trainingReviews.comment,
        isPublic: trainingReviews.isPublic,
        createdAt: trainingReviews.createdAt,
        updatedAt: trainingReviews.updatedAt,
        authorName: user.name,
        authorImage: user.image,
      })
      .from(trainingReviews)
      .innerJoin(user, eq(trainingReviews.userId, user.id))
      .where(eq(trainingReviews.trainingId, trainingId))
      .orderBy(desc(trainingReviews.updatedAt));

    return rows.map((row) => ({
      id: row.id,
      trainingId: row.trainingId,
      userId: row.userId,
      rating: row.rating,
      comment: row.comment,
      isPublic: row.isPublic,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      author: {
        id: row.userId,
        name: row.authorName,
        image: row.authorImage,
      },
    }));
  }

  return {
    async getTrainingContext(trainingId, actorId) {
      const tRows = await db
        .select({
          id: trainings.id,
          createdBy: trainings.createdBy,
          status: trainings.status,
          isPublic: trainings.isPublic,
        })
        .from(trainings)
        .where(eq(trainings.id, trainingId))
        .limit(1);

      const t = tRows[0];
      if (!t) return null;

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
        id: t.id,
        createdBy: t.createdBy,
        status: t.status,
        isPublic: t.isPublic,
        permissionLevel: permRows[0]?.permission ?? null,
      };
    },

    listReviewsForTraining: selectAllReviews,

    async upsertReview(input) {
      const now = new Date();
      await db
        .insert(trainingReviews)
        .values({
          trainingId: input.trainingId,
          userId: input.userId,
          rating: input.rating,
          comment: input.comment,
          isPublic: input.isPublic,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [trainingReviews.trainingId, trainingReviews.userId],
          set: {
            rating: input.rating,
            comment: input.comment,
            isPublic: input.isPublic,
            updatedAt: now,
          },
        });

      const all = await selectAllReviews(input.trainingId);
      const found = all.find((r) => r.userId === input.userId);
      if (!found) {
        throw new Error('Failed to load saved training review');
      }
      return found;
    },

    async deleteReviewByUser(trainingId, userId) {
      const deleted = await db
        .delete(trainingReviews)
        .where(
          and(
            eq(trainingReviews.trainingId, trainingId),
            eq(trainingReviews.userId, userId),
          ),
        )
        .returning({ id: trainingReviews.id });
      return Boolean(deleted[0]);
    },
  };
}

export interface ReviewsRoutesOptions {
  repository?: ReviewsRepository;
}

/**
 * Registers training 1-5 star ratings & written reviews routes.
 * All ratings (public and owner-only private) contribute to the global average & count.
 */
export function registerReviewRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
  options?: ReviewsRoutesOptions,
): void {
  const guards = createAuthGuards(deps.auth);
  const repo = options?.repository ?? createDrizzleReviewsRepository(deps.db);

  app.get(
    '/api/v1/trainings/:id/reviews',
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

      const isOwner = canManageTrainingOwnership(
        actor.role,
        actor.id,
        training,
        training.permissionLevel,
      );
      const all = await repo.listReviewsForTraining(params.data.id);
      return reply.code(200).send(summarizeReviews(all, actor.id, isOwner));
    },
  );

  app.put(
    '/api/v1/trainings/:id/reviews/me',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Training id must be a valid UUID',
        });
      }

      const parsed = upsertReviewBodySchema.safeParse(request.body);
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
          message: 'You do not have permission to review this training',
        });
      }

      const review = await repo.upsertReview({
        trainingId: params.data.id,
        userId: actor.id,
        rating: parsed.data.rating,
        comment: parsed.data.comment ?? '',
        isPublic: parsed.data.isPublic ?? true,
      });

      const isOwner = canManageTrainingOwnership(
        actor.role,
        actor.id,
        training,
        training.permissionLevel,
      );
      const all = await repo.listReviewsForTraining(params.data.id);
      const { summary, reviews } = summarizeReviews(all, actor.id, isOwner);

      return reply.code(200).send({ review, summary, reviews });
    },
  );

  app.delete(
    '/api/v1/trainings/:id/reviews/me',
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
          message: 'You do not have permission to access this training',
        });
      }

      await repo.deleteReviewByUser(params.data.id, actor.id);
      const isOwner = canManageTrainingOwnership(
        actor.role,
        actor.id,
        training,
        training.permissionLevel,
      );
      const all = await repo.listReviewsForTraining(params.data.id);
      const { summary, reviews } = summarizeReviews(all, actor.id, isOwner);

      return reply.code(200).send({ deleted: true, summary, reviews });
    },
  );
}
