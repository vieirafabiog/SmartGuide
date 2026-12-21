import { and, desc, eq, ilike, inArray, ne, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { canEditTraining, canViewTraining } from '../../auth/permissions.js';
import { getManageableTrainingIds, resolveEffectiveTrainingPermission } from '../../auth/training-access.js';
import type { Database } from '../../db/index.js';
import {
  stepQuestions,
  trainingGroupPermissions,
  trainingPermissions,
  trainings,
  trainingSteps,
  user,
  userGroups,
} from '../../db/schema/index.js';
import { createNotifications } from '../notifications/notifications.service.js';

const stepIdParamSchema = z.object({ stepId: z.string().uuid() });
const questionIdParamSchema = z.object({ questionId: z.string().uuid() });

const createQuestionSchema = z.object({
  subject: z.string().trim().min(2).max(160),
  body: z.string().trim().min(2).max(4000),
  isPrivate: z.boolean().optional().default(false),
});

const answerQuestionSchema = z.object({
  answer: z.string().trim().min(1).max(4000),
});

export function registerQuestionRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  async function canAnswerForTraining(
    trainingId: string,
    actorId: string,
    actorRole: string,
  ): Promise<boolean> {
    if (actorRole === 'admin' || actorRole === 'manager') return true;
    const [tr] = await deps.db
      .select({ createdBy: trainings.createdBy })
      .from(trainings)
      .where(eq(trainings.id, trainingId))
      .limit(1);
    if (!tr) return false;
    if (tr.createdBy === actorId) return true;

    const [direct] = await deps.db
      .select({ permission: trainingPermissions.permission })
      .from(trainingPermissions)
      .where(
        and(
          eq(trainingPermissions.trainingId, trainingId),
          eq(trainingPermissions.userId, actorId),
        ),
      )
      .limit(1);
    if (canEditTraining(actorRole as 'admin' | 'manager' | 'creator' | 'user', actorId, tr, direct?.permission ?? null)) {
      return true;
    }

    const groupPerms = await deps.db
      .select({ permission: trainingGroupPermissions.permission })
      .from(trainingGroupPermissions)
      .innerJoin(userGroups, eq(trainingGroupPermissions.groupId, userGroups.groupId))
      .where(
        and(
          eq(trainingGroupPermissions.trainingId, trainingId),
          eq(userGroups.userId, actorId),
        ),
      );
    return groupPerms.some((p) => p.permission === 'owner' || p.permission === 'editor');
  }

  /** List formal questions for a specific step. */
  app.get(
    '/api/v1/steps/:stepId/questions',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = stepIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid step ID' });
      }
      const [step] = await deps.db
        .select({
          id: trainingSteps.id,
          trainingId: trainingSteps.trainingId,
          createdBy: trainings.createdBy,
          status: trainings.status,
          isPublic: trainings.isPublic,
        })
        .from(trainingSteps)
        .innerJoin(trainings, eq(trainingSteps.trainingId, trainings.id))
        .where(eq(trainingSteps.id, params.data.stepId))
        .limit(1);
      if (!step) {
        return reply.code(404).send({ errorCode: 'STEP_NOT_FOUND', message: 'Step not found' });
      }

      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, step.trainingId, actor.id);
      if (!canViewTraining(actor.role, actor.id, step, perm)) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      const canAnswer = await canAnswerForTraining(step.trainingId, actor.id, actor.role);
      const answerer = alias(user, 'answerer');

      const rows = await deps.db
        .select({
          id: stepQuestions.id,
          trainingId: stepQuestions.trainingId,
          stepId: stepQuestions.stepId,
          userId: stepQuestions.userId,
          authorName: user.name,
          authorEmail: user.email,
          subject: stepQuestions.subject,
          body: stepQuestions.body,
          isPrivate: stepQuestions.isPrivate,
          status: stepQuestions.status,
          answer: stepQuestions.answer,
          answeredBy: stepQuestions.answeredBy,
          answeredByName: answerer.name,
          answeredAt: stepQuestions.answeredAt,
          createdAt: stepQuestions.createdAt,
        })
        .from(stepQuestions)
        .innerJoin(user, eq(stepQuestions.userId, user.id))
        .leftJoin(answerer, eq(stepQuestions.answeredBy, answerer.id))
        .where(eq(stepQuestions.stepId, step.id))
        .orderBy(desc(stepQuestions.createdAt));

      const visible = rows
        .filter((r) => !r.isPrivate || canAnswer || r.userId === actor.id)
        .map((r) => ({
          ...r,
          canAnswer,
          canDelete: r.userId === actor.id || actor.role === 'admin' || canAnswer,
        }));

      return reply.code(200).send({ questions: visible, canAnswer });
    },
  );

  /** Create a formal question attached to a specific step. */
  app.post(
    '/api/v1/steps/:stepId/questions',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = stepIdParamSchema.safeParse(request.params);
      const body = createQuestionSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: body.success ? 'Invalid step ID' : body.error.issues.map((i) => i.message).join('; '),
        });
      }

      const [step] = await deps.db
        .select({
          id: trainingSteps.id,
          title: trainingSteps.title,
          trainingId: trainingSteps.trainingId,
          trainingTitle: trainings.title,
          trainingOwnerId: trainings.createdBy,
          status: trainings.status,
          isPublic: trainings.isPublic,
        })
        .from(trainingSteps)
        .innerJoin(trainings, eq(trainingSteps.trainingId, trainings.id))
        .where(eq(trainingSteps.id, params.data.stepId))
        .limit(1);

      if (!step) {
        return reply.code(404).send({ errorCode: 'STEP_NOT_FOUND', message: 'Step not found' });
      }

      const actor = request.currentUser!;
      const perm = await resolveEffectiveTrainingPermission(deps.db, step.trainingId, actor.id);
      if (
        !canViewTraining(
          actor.role,
          actor.id,
          { createdBy: step.trainingOwnerId, status: step.status, isPublic: step.isPublic },
          perm,
        )
      ) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      const [created] = await deps.db
        .insert(stepQuestions)
        .values({
          trainingId: step.trainingId,
          stepId: step.id,
          userId: actor.id,
          subject: body.data.subject,
          body: body.data.body,
          isPrivate: body.data.isPrivate,
          status: 'pending',
        })
        .returning();

      // Notify training owner & editors (excluding author)
      const editorPerms = await deps.db
        .select({ userId: trainingPermissions.userId })
        .from(trainingPermissions)
        .where(
          and(
            eq(trainingPermissions.trainingId, step.trainingId),
            inArray(trainingPermissions.permission, ['owner', 'editor']),
          ),
        );
      const notifyIds = Array.from(
        new Set([step.trainingOwnerId, ...editorPerms.map((e) => e.userId)]),
      ).filter((uid) => uid && uid !== actor.id);

      if (notifyIds.length > 0) {
        await createNotifications(
          deps.db,
          notifyIds.map((uid) => ({
            userId: uid,
            type: 'info',
            title: `Nova dúvida em "${step.trainingTitle}"`,
            message: `${actor.name} perguntou na etapa "${step.title}": ${body.data.subject}`,
            linkPath: `/training/${step.trainingId}?mode=study&stepId=${step.id}`,
          })),
        );
      }

      return reply.code(201).send({ question: created });
    },
  );

  /** Answer a formal step question (marks status='answered' and notifies the learner). */
  app.patch(
    '/api/v1/questions/:questionId/answer',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = questionIdParamSchema.safeParse(request.params);
      const body = answerQuestionSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid answer payload' });
      }

      const [q] = await deps.db
        .select({
          id: stepQuestions.id,
          trainingId: stepQuestions.trainingId,
          stepId: stepQuestions.stepId,
          userId: stepQuestions.userId,
          subject: stepQuestions.subject,
          trainingTitle: trainings.title,
        })
        .from(stepQuestions)
        .innerJoin(trainings, eq(stepQuestions.trainingId, trainings.id))
        .where(eq(stepQuestions.id, params.data.questionId))
        .limit(1);

      if (!q) {
        return reply.code(404).send({ errorCode: 'QUESTION_NOT_FOUND', message: 'Question not found' });
      }

      const actor = request.currentUser!;
      const allowed = await canAnswerForTraining(q.trainingId, actor.id, actor.role);
      if (!allowed) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Cannot answer this question' });
      }

      const [updated] = await deps.db
        .update(stepQuestions)
        .set({
          answer: body.data.answer,
          status: 'answered',
          answeredBy: actor.id,
          answeredAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(stepQuestions.id, q.id))
        .returning();

      if (q.userId !== actor.id) {
        await createNotifications(deps.db, [
          {
            userId: q.userId,
            type: 'info',
            title: 'Sua dúvida foi respondida',
            message: `${actor.name} respondeu "${q.subject}" em "${q.trainingTitle}".`,
            linkPath: `/training/${q.trainingId}?mode=study&stepId=${q.stepId}`,
          },
        ]);
      }

      return reply.code(200).send({
        question: {
          ...updated,
          answeredByName: actor.name,
        },
      });
    },
  );

  /** Delete a step question. */
  app.delete(
    '/api/v1/questions/:questionId',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = questionIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid question ID' });
      }
      const [q] = await deps.db
        .select({ id: stepQuestions.id, userId: stepQuestions.userId, trainingId: stepQuestions.trainingId })
        .from(stepQuestions)
        .where(eq(stepQuestions.id, params.data.questionId))
        .limit(1);
      if (!q) {
        return reply.code(404).send({ errorCode: 'QUESTION_NOT_FOUND', message: 'Question not found' });
      }
      const actor = request.currentUser!;
      const canMod = await canAnswerForTraining(q.trainingId, actor.id, actor.role);
      if (q.userId !== actor.id && !canMod) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      await deps.db.delete(stepQuestions).where(eq(stepQuestions.id, q.id));
      return reply.code(204).send();
    },
  );

  /**
   * "Minhas dúvidas" for My Learning:
   * - pending: questions I asked awaiting answer
   * - answered: questions I asked that have been answered
   * - toAnswer: pending questions from trainings I can answer (admin/manager/owner/editor)
   */
  app.get(
    '/api/v1/questions/mine',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const actor = request.currentUser!;
      const answerer = alias(user, 'answerer');

      const myAsked = await deps.db
        .select({
          id: stepQuestions.id,
          trainingId: stepQuestions.trainingId,
          trainingTitle: trainings.title,
          stepId: stepQuestions.stepId,
          stepTitle: trainingSteps.title,
          userId: stepQuestions.userId,
          authorName: user.name,
          authorEmail: user.email,
          subject: stepQuestions.subject,
          body: stepQuestions.body,
          isPrivate: stepQuestions.isPrivate,
          status: stepQuestions.status,
          answer: stepQuestions.answer,
          answeredByName: answerer.name,
          answeredAt: stepQuestions.answeredAt,
          createdAt: stepQuestions.createdAt,
        })
        .from(stepQuestions)
        .innerJoin(trainings, eq(stepQuestions.trainingId, trainings.id))
        .innerJoin(trainingSteps, eq(stepQuestions.stepId, trainingSteps.id))
        .innerJoin(user, eq(stepQuestions.userId, user.id))
        .leftJoin(answerer, eq(stepQuestions.answeredBy, answerer.id))
        .where(eq(stepQuestions.userId, actor.id))
        .orderBy(desc(stepQuestions.createdAt))
        .limit(50);

      const pending = myAsked.filter((q) => q.status === 'pending');
      const answered = myAsked.filter((q) => q.status === 'answered');

      // Determine trainings this user can answer
      let toAnswer: typeof myAsked = [];
      if (actor.role === 'admin' || actor.role === 'manager') {
        toAnswer = await deps.db
          .select({
            id: stepQuestions.id,
            trainingId: stepQuestions.trainingId,
            trainingTitle: trainings.title,
            stepId: stepQuestions.stepId,
            stepTitle: trainingSteps.title,
            userId: stepQuestions.userId,
            authorName: user.name,
            authorEmail: user.email,
            subject: stepQuestions.subject,
            body: stepQuestions.body,
            isPrivate: stepQuestions.isPrivate,
            status: stepQuestions.status,
            answer: stepQuestions.answer,
            answeredByName: answerer.name,
            answeredAt: stepQuestions.answeredAt,
            createdAt: stepQuestions.createdAt,
          })
          .from(stepQuestions)
          .innerJoin(trainings, eq(stepQuestions.trainingId, trainings.id))
          .innerJoin(trainingSteps, eq(stepQuestions.stepId, trainingSteps.id))
          .innerJoin(user, eq(stepQuestions.userId, user.id))
          .leftJoin(answerer, eq(stepQuestions.answeredBy, answerer.id))
          .where(eq(stepQuestions.status, 'pending'))
          .orderBy(desc(stepQuestions.createdAt))
          .limit(50);
      } else {
        const [ownedRows, directPermRows, groupPermRows] = await Promise.all([
          deps.db
            .select({ id: trainings.id })
            .from(trainings)
            .where(eq(trainings.createdBy, actor.id)),
          deps.db
            .select({ id: trainingPermissions.trainingId })
            .from(trainingPermissions)
            .where(
              and(
                eq(trainingPermissions.userId, actor.id),
                inArray(trainingPermissions.permission, ['owner', 'editor']),
              ),
            ),
          deps.db
            .select({ id: trainingGroupPermissions.trainingId })
            .from(trainingGroupPermissions)
            .innerJoin(userGroups, eq(trainingGroupPermissions.groupId, userGroups.groupId))
            .where(
              and(
                eq(userGroups.userId, actor.id),
                inArray(trainingGroupPermissions.permission, ['owner', 'editor']),
              ),
            ),
        ]);

        const manageableIds = Array.from(
          new Set([
            ...ownedRows.map((r) => r.id),
            ...directPermRows.map((r) => r.id),
            ...groupPermRows.map((r) => r.id),
          ]),
        );

        if (manageableIds.length > 0) {
          toAnswer = await deps.db
            .select({
              id: stepQuestions.id,
              trainingId: stepQuestions.trainingId,
              trainingTitle: trainings.title,
              stepId: stepQuestions.stepId,
              stepTitle: trainingSteps.title,
              userId: stepQuestions.userId,
              authorName: user.name,
              authorEmail: user.email,
              subject: stepQuestions.subject,
              body: stepQuestions.body,
              isPrivate: stepQuestions.isPrivate,
              status: stepQuestions.status,
              answer: stepQuestions.answer,
              answeredByName: answerer.name,
              answeredAt: stepQuestions.answeredAt,
              createdAt: stepQuestions.createdAt,
            })
            .from(stepQuestions)
            .innerJoin(trainings, eq(stepQuestions.trainingId, trainings.id))
            .innerJoin(trainingSteps, eq(stepQuestions.stepId, trainingSteps.id))
            .innerJoin(user, eq(stepQuestions.userId, user.id))
            .leftJoin(answerer, eq(stepQuestions.answeredBy, answerer.id))
            .where(
              and(
                eq(stepQuestions.status, 'pending'),
                inArray(stepQuestions.trainingId, manageableIds),
                ne(stepQuestions.userId, actor.id),
              ),
            )
            .orderBy(desc(stepQuestions.createdAt))
            .limit(50);
        }
      }

      return reply.code(200).send({
        pending,
        answered,
        toAnswer,
        counts: {
          pending: pending.length,
          answered: answered.length,
          toAnswer: toAnswer.length,
        },
      });
    },
  );

  /** Management Q&A Inbox (all formal step questions with filters). */
  app.get(
    '/api/v1/questions/inbox',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as { status?: string; search?: string; trainingId?: string };
      const conditions = [];
      const actor = request.currentUser!;

      if (actor.role === 'creator') {
        const manageableIds = await getManageableTrainingIds(deps.db, actor.id);
        if (manageableIds.length === 0) {
          return reply.code(200).send({ items: [] });
        }
        conditions.push(inArray(stepQuestions.trainingId, manageableIds));
      }

      if (q.status === 'pending' || q.status === 'answered') {
        conditions.push(eq(stepQuestions.status, q.status));
      }
      if (q.trainingId && z.string().uuid().safeParse(q.trainingId).success) {
        conditions.push(eq(stepQuestions.trainingId, q.trainingId));
      }
      if (q.search?.trim()) {
        const pat = `%${q.search.trim()}%`;
        const cond = or(
          ilike(stepQuestions.subject, pat),
          ilike(stepQuestions.body, pat),
          ilike(trainings.title, pat),
          ilike(trainingSteps.title, pat),
          ilike(user.name, pat),
        );
        if (cond) conditions.push(cond);
      }

      const answerer = alias(user, 'answerer');
      const rows = await deps.db
        .select({
          id: stepQuestions.id,
          trainingId: stepQuestions.trainingId,
          trainingTitle: trainings.title,
          stepId: stepQuestions.stepId,
          stepTitle: trainingSteps.title,
          userId: stepQuestions.userId,
          authorName: user.name,
          authorEmail: user.email,
          subject: stepQuestions.subject,
          body: stepQuestions.body,
          isPrivate: stepQuestions.isPrivate,
          status: stepQuestions.status,
          answer: stepQuestions.answer,
          answeredByName: answerer.name,
          answeredAt: stepQuestions.answeredAt,
          createdAt: stepQuestions.createdAt,
        })
        .from(stepQuestions)
        .innerJoin(trainings, eq(stepQuestions.trainingId, trainings.id))
        .innerJoin(trainingSteps, eq(stepQuestions.stepId, trainingSteps.id))
        .innerJoin(user, eq(stepQuestions.userId, user.id))
        .leftJoin(answerer, eq(stepQuestions.answeredBy, answerer.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(stepQuestions.createdAt))
        .limit(100);

      return reply.code(200).send({ items: rows });
    },
  );
}
