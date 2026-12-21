import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { canManageTrainingOwnership, canViewTraining } from '../../auth/permissions.js';
import type { Database } from '../../db/index.js';
import {
  stepComments,
  trainingPermissions,
  trainings,
  trainingSteps,
  user,
  type PermissionLevel,
  type TrainingStatus,
} from '../../db/schema/index.js';

export interface StepCommentRecord {
  id: string;
  trainingId: string;
  stepId: string;
  userId: string;
  parentId: string | null;
  content: string;
  isPrivate: boolean;
  createdAt: Date;
  updatedAt: Date;
  author: {
    id: string;
    name: string;
    image: string | null;
  };
}

export interface StepCommentThread extends StepCommentRecord {
  replies: StepCommentRecord[];
}

export interface CommentTrainingContext {
  id: string;
  createdBy: string;
  status: TrainingStatus;
  isPublic: boolean;
  allowComments: boolean;
  permissionLevel: PermissionLevel | null;
}

export interface CommentsRepository {
  getStepTrainingContext(
    trainingId: string,
    stepId: string,
    actorId: string,
  ): Promise<CommentTrainingContext | null>;
  getCommentWithTraining(
    commentId: string,
    actorId: string,
  ): Promise<{ comment: StepCommentRecord; training: CommentTrainingContext } | null>;
  listStepComments(stepId: string): Promise<StepCommentRecord[]>;
  findCommentById(commentId: string): Promise<StepCommentRecord | null>;
  createComment(input: {
    trainingId: string;
    stepId: string;
    userId: string;
    parentId: string | null;
    content: string;
    isPrivate: boolean;
  }): Promise<StepCommentRecord>;
  deleteComment(commentId: string): Promise<boolean>;
}

const stepCommentsParamSchema = z.object({
  id: z.string().uuid(),
  stepId: z.string().uuid(),
});

const commentIdParamSchema = z.object({
  commentId: z.string().uuid(),
});

const createCommentSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  parentId: z.string().uuid().nullable().optional(),
  isPrivate: z.boolean().optional(),
});

export function buildVisibleCommentThreads(
  rawComments: readonly StepCommentRecord[],
  actorId: string,
  isTrainingOwner: boolean,
): StepCommentThread[] {
  const byId = new Map<string, StepCommentRecord>(rawComments.map((c) => [c.id, c]));

  const isCommentVisibleToActor = (comment: StepCommentRecord): boolean => {
    if (isTrainingOwner || comment.userId === actorId) return true;
    const parent = comment.parentId ? byId.get(comment.parentId) : undefined;
    if (parent && parent.isPrivate) {
      return parent.userId === actorId;
    }
    return !comment.isPrivate;
  };

  const visible = rawComments.filter(isCommentVisibleToActor);
  const roots = new Map<string, StepCommentThread>();
  const standalone: StepCommentThread[] = [];

  for (const item of visible) {
    if (!item.parentId) {
      const node: StepCommentThread = { ...item, replies: [] };
      roots.set(item.id, node);
      standalone.push(node);
    }
  }

  for (const item of visible) {
    if (item.parentId) {
      // Attach directly to root parent (flatten nested replies under the root thread)
      let currentParent = byId.get(item.parentId);
      while (currentParent?.parentId && byId.has(currentParent.parentId)) {
        currentParent = byId.get(currentParent.parentId);
      }
      const rootNode = currentParent ? roots.get(currentParent.id) : undefined;
      if (rootNode) {
        rootNode.replies.push(item);
      }
    }
  }

  return standalone;
}

export function createDrizzleCommentsRepository(db: Database): CommentsRepository {
  async function loadTrainingContext(
    trainingId: string,
    actorId: string,
  ): Promise<CommentTrainingContext | null> {
    const tRows = await db
      .select({
        id: trainings.id,
        createdBy: trainings.createdBy,
        status: trainings.status,
        isPublic: trainings.isPublic,
        allowComments: trainings.allowComments,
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
      allowComments: t.allowComments,
      permissionLevel: permRows[0]?.permission ?? null,
    };
  }

  async function selectCommentById(commentId: string): Promise<StepCommentRecord | null> {
    const rows = await db
      .select({
        id: stepComments.id,
        trainingId: stepComments.trainingId,
        stepId: stepComments.stepId,
        userId: stepComments.userId,
        parentId: stepComments.parentId,
        content: stepComments.content,
        isPrivate: stepComments.isPrivate,
        createdAt: stepComments.createdAt,
        updatedAt: stepComments.updatedAt,
        authorName: user.name,
        authorImage: user.image,
      })
      .from(stepComments)
      .innerJoin(user, eq(stepComments.userId, user.id))
      .where(eq(stepComments.id, commentId))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      trainingId: row.trainingId,
      stepId: row.stepId,
      userId: row.userId,
      parentId: row.parentId,
      content: row.content,
      isPrivate: row.isPrivate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      author: {
        id: row.userId,
        name: row.authorName,
        image: row.authorImage,
      },
    };
  }

  return {
    async getStepTrainingContext(trainingId, stepId, actorId) {
      const stepRows = await db
        .select({ id: trainingSteps.id })
        .from(trainingSteps)
        .where(and(eq(trainingSteps.id, stepId), eq(trainingSteps.trainingId, trainingId)))
        .limit(1);

      if (!stepRows[0]) return null;
      return loadTrainingContext(trainingId, actorId);
    },

    async getCommentWithTraining(commentId, actorId) {
      const comment = await selectCommentById(commentId);
      if (!comment) return null;
      const training = await loadTrainingContext(comment.trainingId, actorId);
      if (!training) return null;
      return { comment, training };
    },

    async listStepComments(stepId) {
      const rows = await db
        .select({
          id: stepComments.id,
          trainingId: stepComments.trainingId,
          stepId: stepComments.stepId,
          userId: stepComments.userId,
          parentId: stepComments.parentId,
          content: stepComments.content,
          isPrivate: stepComments.isPrivate,
          createdAt: stepComments.createdAt,
          updatedAt: stepComments.updatedAt,
          authorName: user.name,
          authorImage: user.image,
        })
        .from(stepComments)
        .innerJoin(user, eq(stepComments.userId, user.id))
        .where(eq(stepComments.stepId, stepId))
        .orderBy(asc(stepComments.createdAt));

      return rows.map((row) => ({
        id: row.id,
        trainingId: row.trainingId,
        stepId: row.stepId,
        userId: row.userId,
        parentId: row.parentId,
        content: row.content,
        isPrivate: row.isPrivate,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        author: {
          id: row.userId,
          name: row.authorName,
          image: row.authorImage,
        },
      }));
    },

    findCommentById: selectCommentById,

    async createComment(input) {
      const inserted = await db
        .insert(stepComments)
        .values({
          trainingId: input.trainingId,
          stepId: input.stepId,
          userId: input.userId,
          parentId: input.parentId,
          content: input.content,
          isPrivate: input.isPrivate,
        })
        .returning({ id: stepComments.id });

      const created = inserted[0]?.id ? await selectCommentById(inserted[0].id) : null;
      if (!created) {
        throw new Error('Failed to load created comment');
      }
      return created;
    },

    async deleteComment(commentId) {
      const deleted = await db
        .delete(stepComments)
        .where(eq(stepComments.id, commentId))
        .returning({ id: stepComments.id });
      return Boolean(deleted[0]);
    },
  };
}

export interface CommentsRoutesOptions {
  repository?: CommentsRepository;
}

/**
 * Registers step-level comments & replies routes with public vs owner-only private visibility.
 */
export function registerCommentRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
  options?: CommentsRoutesOptions,
): void {
  const guards = createAuthGuards(deps.auth);
  const repo = options?.repository ?? createDrizzleCommentsRepository(deps.db);

  app.get(
    '/api/v1/trainings/:id/steps/:stepId/comments',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = stepCommentsParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Training and step ids must be valid UUIDs',
        });
      }

      const actor = request.currentUser!;
      const training = await repo.getStepTrainingContext(
        params.data.id,
        params.data.stepId,
        actor.id,
      );
      if (!training) {
        return reply.code(404).send({
          errorCode: 'STEP_NOT_FOUND',
          message: 'Step not found in this training',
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
      const raw = await repo.listStepComments(params.data.stepId);
      const comments = buildVisibleCommentThreads(raw, actor.id, isOwner);

      return reply.code(200).send({
        allowComments: training.allowComments,
        comments,
      });
    },
  );

  app.post(
    '/api/v1/trainings/:id/steps/:stepId/comments',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = stepCommentsParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Training and step ids must be valid UUIDs',
        });
      }

      const parsed = createCommentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const actor = request.currentUser!;
      const training = await repo.getStepTrainingContext(
        params.data.id,
        params.data.stepId,
        actor.id,
      );
      if (!training) {
        return reply.code(404).send({
          errorCode: 'STEP_NOT_FOUND',
          message: 'Step not found in this training',
        });
      }

      if (!canViewTraining(actor.role, actor.id, training, training.permissionLevel)) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'You do not have permission to access this training',
        });
      }

      if (!training.allowComments) {
        return reply.code(403).send({
          errorCode: 'COMMENTS_DISABLED',
          message: 'Comments are disabled for this training',
        });
      }

      const isOwner = canManageTrainingOwnership(
        actor.role,
        actor.id,
        training,
        training.permissionLevel,
      );

      let effectiveParentId = parsed.data.parentId ?? null;
      let effectiveIsPrivate = parsed.data.isPrivate ?? false;

      if (effectiveParentId) {
        const parent = await repo.findCommentById(effectiveParentId);
        if (!parent || parent.stepId !== params.data.stepId || parent.trainingId !== params.data.id) {
          return reply.code(404).send({
            errorCode: 'COMMENT_NOT_FOUND',
            message: 'Parent comment not found in this step',
          });
        }

        if (parent.parentId) {
          const rootParent = await repo.findCommentById(parent.parentId);
          if (rootParent && rootParent.stepId === params.data.stepId) {
            effectiveParentId = rootParent.id;
            if (rootParent.isPrivate) {
              if (!isOwner && rootParent.userId !== actor.id) {
                return reply.code(403).send({
                  errorCode: 'FORBIDDEN',
                  message: 'You cannot reply to a private comment thread',
                });
              }
              effectiveIsPrivate = true;
            }
          }
        }

        if (parent.isPrivate) {
          if (!isOwner && parent.userId !== actor.id) {
            return reply.code(403).send({
              errorCode: 'FORBIDDEN',
              message: 'You cannot reply to a private comment thread',
            });
          }
          effectiveIsPrivate = true;
        }
      }

      const comment = await repo.createComment({
        trainingId: params.data.id,
        stepId: params.data.stepId,
        userId: actor.id,
        parentId: effectiveParentId,
        content: parsed.data.content,
        isPrivate: effectiveIsPrivate,
      });

      return reply.code(201).send({ comment });
    },
  );

  app.delete(
    '/api/v1/comments/:commentId',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = commentIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_ID',
          message: 'Comment id must be a valid UUID',
        });
      }

      const actor = request.currentUser!;
      const context = await repo.getCommentWithTraining(params.data.commentId, actor.id);
      if (!context) {
        return reply.code(404).send({
          errorCode: 'COMMENT_NOT_FOUND',
          message: 'Comment not found',
        });
      }

      const isAuthor = context.comment.userId === actor.id;
      const isOwner = canManageTrainingOwnership(
        actor.role,
        actor.id,
        context.training,
        context.training.permissionLevel,
      );

      if (!isAuthor && !isOwner) {
        return reply.code(403).send({
          errorCode: 'FORBIDDEN',
          message: 'You do not have permission to delete this comment',
        });
      }

      await repo.deleteComment(params.data.commentId);
      return reply.code(200).send({ deleted: true, id: params.data.commentId });
    },
  );
}
