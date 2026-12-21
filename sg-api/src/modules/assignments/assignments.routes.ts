import { and, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { isPgForeignKeyViolation } from '../../db/pg-error.js';
import type { Database } from '../../db/index.js';
import {
  ASSIGNMENT_TARGET_TYPES,
  categories,
  certificates,
  groups,
  learningPathItems,
  learningPaths,
  quizAttempts,
  quizzes,
  trainingAssignments,
  trainingCategories,
  trainingProgress,
  trainings,
  trainingSteps,
  user,
  userGroups,
} from '../../db/schema/index.js';
import { createNotifications } from '../notifications/notifications.service.js';
import { dispatchWebhookEvent } from '../webhooks/webhooks.service.js';

const assignmentIdParamSchema = z.object({
  id: z.string().uuid(),
});

const createAssignmentSchema = z
  .object({
    trainingId: z.string().uuid(),
    targetType: z.enum(ASSIGNMENT_TARGET_TYPES),
    targetUserId: z.string().min(1).optional(),
    targetGroupId: z.string().uuid().optional(),
    isMandatory: z.boolean().optional().default(true),
    dueDate: z.string().datetime().nullable().optional(),
    notes: z.string().trim().max(500).optional().default(''),
  })
  .refine(
    (d) =>
      (d.targetType === 'user' && Boolean(d.targetUserId)) ||
      (d.targetType === 'group' && Boolean(d.targetGroupId)),
    { message: 'targetUserId or targetGroupId must match targetType' },
  );

const updateAssignmentSchema = z.object({
  isMandatory: z.boolean().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
});

export function registerAssignmentRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  /** Learner's resolved assignments (direct + via groups), deduplicated per training. */
  app.get(
    '/api/v1/assignments/me',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const userId = request.currentUser!.id;

      const userGroupRows = await deps.db
        .select({ groupId: userGroups.groupId })
        .from(userGroups)
        .where(eq(userGroups.userId, userId));
      const groupIds = userGroupRows.map((g) => g.groupId);

      const directAssignments = await deps.db
        .select()
        .from(trainingAssignments)
        .where(
          and(
            eq(trainingAssignments.targetType, 'user'),
            eq(trainingAssignments.targetUserId, userId),
          ),
        );

      const groupAssignments =
        groupIds.length > 0
          ? await deps.db
              .select()
              .from(trainingAssignments)
              .where(
                and(
                  eq(trainingAssignments.targetType, 'group'),
                  inArray(trainingAssignments.targetGroupId, groupIds),
                ),
              )
          : [];

      const allRaw = [...directAssignments, ...groupAssignments];
      if (allRaw.length === 0) {
        return reply.code(200).send({
          assignments: [],
          summary: { total: 0, pending: 0, inProgress: 0, overdue: 0, completed: 0 },
        });
      }

      // Deduplicate per trainingId (prefer mandatory + earliest dueDate)
      const byTraining = new Map<string, (typeof allRaw)[number]>();
      for (const item of allRaw) {
        const existing = byTraining.get(item.trainingId);
        if (!existing) {
          byTraining.set(item.trainingId, item);
          continue;
        }
        const mergedMandatory = existing.isMandatory || item.isMandatory;
        let mergedDue = existing.dueDate;
        if (item.dueDate && (!mergedDue || item.dueDate < mergedDue)) {
          mergedDue = item.dueDate;
        }
        byTraining.set(item.trainingId, {
          ...existing,
          isMandatory: mergedMandatory,
          dueDate: mergedDue,
        });
      }

      const trainingIds = Array.from(byTraining.keys());

      const trainingRows = await deps.db
        .select({
          id: trainings.id,
          title: trainings.title,
          description: trainings.description,
          coverUrl: trainings.coverUrl,
          status: trainings.status,
          estimatedMinutes: trainings.estimatedMinutes,
          certificateEnabled: trainings.certificateEnabled,
        })
        .from(trainings)
        .where(inArray(trainings.id, trainingIds));

      const trainingMap = new Map(trainingRows.map((t) => [t.id, t]));

      // Categories
      const catRows = await deps.db
        .select({
          trainingId: trainingCategories.trainingId,
          categoryName: categories.name,
        })
        .from(trainingCategories)
        .innerJoin(categories, eq(trainingCategories.categoryId, categories.id))
        .where(inArray(trainingCategories.trainingId, trainingIds));
      const catMap = new Map<string, string>();
      for (const r of catRows) {
        if (!catMap.has(r.trainingId)) catMap.set(r.trainingId, r.categoryName);
      }

      // Steps & progress
      const stepRows = await deps.db
        .select({ trainingId: trainingSteps.trainingId, id: trainingSteps.id })
        .from(trainingSteps)
        .where(inArray(trainingSteps.trainingId, trainingIds));
      const totalStepsMap = new Map<string, number>();
      for (const s of stepRows) {
        totalStepsMap.set(s.trainingId, (totalStepsMap.get(s.trainingId) ?? 0) + 1);
      }

      const progressRows = await deps.db
        .select({ trainingId: trainingProgress.trainingId })
        .from(trainingProgress)
        .where(
          and(
            eq(trainingProgress.userId, userId),
            eq(trainingProgress.completed, true),
            inArray(trainingProgress.trainingId, trainingIds),
          ),
        );
      const completedStepsMap = new Map<string, number>();
      for (const p of progressRows) {
        completedStepsMap.set(p.trainingId, (completedStepsMap.get(p.trainingId) ?? 0) + 1);
      }

      // Quizzes & attempts (support multiple quizzes per training)
      const quizRows = await deps.db
        .select({
          id: quizzes.id,
          trainingId: quizzes.trainingId,
          isRequired: quizzes.isRequired,
        })
        .from(quizzes)
        .where(inArray(quizzes.trainingId, trainingIds));
      const quizzesByTraining = new Map<string, typeof quizRows>();
      for (const q of quizRows) {
        const list = quizzesByTraining.get(q.trainingId) ?? [];
        list.push(q);
        quizzesByTraining.set(q.trainingId, list);
      }
      const quizIds = quizRows.map((q) => q.id);

      const attemptRows =
        quizIds.length > 0
          ? await deps.db
              .select({
                quizId: quizAttempts.quizId,
                passed: quizAttempts.passed,
                status: quizAttempts.status,
              })
              .from(quizAttempts)
              .where(and(eq(quizAttempts.userId, userId), inArray(quizAttempts.quizId, quizIds)))
          : [];

      const quizPassedSet = new Set(attemptRows.filter((a) => a.passed).map((a) => a.quizId));
      const quizPendingSet = new Set(
        attemptRows.filter((a) => a.status === 'pending_review').map((a) => a.quizId),
      );

      // Certificates
      const certRows = await deps.db
        .select({
          trainingId: certificates.trainingId,
          code: certificates.code,
        })
        .from(certificates)
        .where(
          and(eq(certificates.userId, userId), inArray(certificates.trainingId, trainingIds)),
        );
      const certMap = new Map(certRows.map((c) => [c.trainingId, c.code]));

      const now = new Date();
      const summary = { total: 0, pending: 0, inProgress: 0, overdue: 0, completed: 0 };

      const items = Array.from(byTraining.values())
        .map((a) => {
          const t = trainingMap.get(a.trainingId);
          if (!t || t.status !== 'published') return null;

          const totalSteps = totalStepsMap.get(t.id) ?? 0;
          const completedSteps = Math.min(completedStepsMap.get(t.id) ?? 0, totalSteps);
          const progressPercent =
            totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

          const tQuizzes = quizzesByTraining.get(t.id) ?? [];
          const hasQuiz = tQuizzes.length > 0;
          const requiredQuizzes = tQuizzes.filter((q) => q.isRequired);
          const quizPassed =
            requiredQuizzes.length > 0
              ? requiredQuizzes.every((q) => quizPassedSet.has(q.id))
              : tQuizzes.some((q) => quizPassedSet.has(q.id));
          const quizPendingReview = tQuizzes.some((q) => quizPendingSet.has(q.id));

          const stepsDone = totalSteps > 0 ? completedSteps >= totalSteps : true;
          const quizDone = requiredQuizzes.every((q) => quizPassedSet.has(q.id));
          const isCompleted = (totalSteps > 0 || hasQuiz) && stepsDone && quizDone;

          let status: 'completed' | 'overdue' | 'in_progress' | 'pending';
          if (isCompleted) {
            status = 'completed';
            summary.completed += 1;
          } else if (a.dueDate && a.dueDate < now) {
            status = 'overdue';
            summary.overdue += 1;
          } else if (completedSteps > 0 || quizPendingReview) {
            status = 'in_progress';
            summary.inProgress += 1;
          } else {
            status = 'pending';
            summary.pending += 1;
          }
          summary.total += 1;

          return {
            assignmentId: a.id,
            trainingId: t.id,
            title: t.title,
            description: t.description,
            coverUrl: t.coverUrl,
            categoryName: catMap.get(t.id) ?? null,
            estimatedMinutes: t.estimatedMinutes,
            isMandatory: a.isMandatory,
            dueDate: a.dueDate,
            notes: a.notes,
            totalSteps,
            completedSteps,
            progressPercent,
            hasQuiz,
            quizPassed,
            quizPendingReview,
            certificateCode: certMap.get(t.id) ?? null,
            status,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => {
          const order = { overdue: 0, in_progress: 1, pending: 2, completed: 3 };
          if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
          if (a.dueDate && b.dueDate) return a.dueDate.getTime() - b.dueDate.getTime();
          if (a.dueDate) return -1;
          if (b.dueDate) return 1;
          return a.title.localeCompare(b.title);
        });

      return reply.code(200).send({ assignments: items, summary });
    },
  );

  /** Admin / Manager list of all assignments with target info and optional pagination. */
  app.get(
    '/api/v1/assignments',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as { page?: string; pageSize?: string };
      const page = Math.max(1, Number(q.page) || 1);
      const pageSize = Math.min(200, Math.max(1, Number(q.pageSize) || 100));

      const rows = await deps.db
        .select({
          id: trainingAssignments.id,
          trainingId: trainingAssignments.trainingId,
          trainingTitle: trainings.title,
          targetType: trainingAssignments.targetType,
          targetUserId: trainingAssignments.targetUserId,
          targetGroupId: trainingAssignments.targetGroupId,
          isMandatory: trainingAssignments.isMandatory,
          dueDate: trainingAssignments.dueDate,
          notes: trainingAssignments.notes,
          createdAt: trainingAssignments.createdAt,
        })
        .from(trainingAssignments)
        .innerJoin(trainings, eq(trainingAssignments.trainingId, trainings.id))
        .orderBy(desc(trainingAssignments.createdAt));

      const total = rows.length;
      const pagedRows = rows.slice((page - 1) * pageSize, page * pageSize);

      const userIds = pagedRows.map((r) => r.targetUserId).filter((x): x is string => Boolean(x));
      const groupIds = pagedRows.map((r) => r.targetGroupId).filter((x): x is string => Boolean(x));

      const userRows =
        userIds.length > 0
          ? await deps.db
              .select({ id: user.id, name: user.name, email: user.email })
              .from(user)
              .where(inArray(user.id, userIds))
          : [];
      const userMap = new Map(userRows.map((u) => [u.id, u]));

      const groupRows =
        groupIds.length > 0
          ? await deps.db
              .select({ id: groups.id, name: groups.name })
              .from(groups)
              .where(inArray(groups.id, groupIds))
          : [];
      const groupMap = new Map(groupRows.map((g) => [g.id, g]));

      const groupMembersRows =
        groupIds.length > 0
          ? await deps.db
              .select({ groupId: userGroups.groupId, userId: userGroups.userId })
              .from(userGroups)
              .where(inArray(userGroups.groupId, groupIds))
          : [];
      const membersByGroup = new Map<string, string[]>();
      for (const m of groupMembersRows) {
        const list = membersByGroup.get(m.groupId) ?? [];
        list.push(m.userId);
        membersByGroup.set(m.groupId, list);
      }

      const enriched = pagedRows.map((r) => {
        const targetName =
          r.targetType === 'user'
            ? (userMap.get(r.targetUserId ?? '')?.name ?? 'Usuário')
            : (groupMap.get(r.targetGroupId ?? '')?.name ?? 'Departamento');
        const totalTargets =
          r.targetType === 'user' ? 1 : (membersByGroup.get(r.targetGroupId ?? '')?.length ?? 0);

        return {
          ...r,
          targetName,
          totalTargets,
        };
      });

      return reply.code(200).send({
        assignments: enriched,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
        },
      });
    },
  );

  app.post(
    '/api/v1/assignments',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = createAssignmentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const data = parsed.data;
      const existingDup = await deps.db
        .select({ id: trainingAssignments.id })
        .from(trainingAssignments)
        .where(
          and(
            eq(trainingAssignments.trainingId, data.trainingId),
            eq(trainingAssignments.targetType, data.targetType),
            data.targetType === 'user'
              ? eq(trainingAssignments.targetUserId, data.targetUserId!)
              : eq(trainingAssignments.targetGroupId, data.targetGroupId!),
          ),
        )
        .limit(1);
      if (existingDup[0]) {
        return reply.code(409).send({
          errorCode: 'DUPLICATE_ASSIGNMENT',
          message: 'This training is already assigned to the selected target',
        });
      }

      let created: typeof trainingAssignments.$inferSelect | undefined;
      try {
        [created] = await deps.db
          .insert(trainingAssignments)
          .values({
            trainingId: data.trainingId,
            targetType: data.targetType,
            targetUserId: data.targetType === 'user' ? data.targetUserId! : null,
            targetGroupId: data.targetType === 'group' ? data.targetGroupId! : null,
            isMandatory: data.isMandatory,
            dueDate: data.dueDate ? new Date(data.dueDate) : null,
            assignedBy: request.currentUser!.id,
            notes: data.notes,
          })
          .returning();
      } catch (err) {
        if (isPgForeignKeyViolation(err)) {
          return reply.code(400).send({
            errorCode: 'INVALID_REFERENCE',
            message: 'Specified training, user, or group does not exist',
          });
        }
        throw err;
      }

      // Dispatch in-app notifications & webhook
      const [tr] = await deps.db
        .select({ title: trainings.title })
        .from(trainings)
        .where(eq(trainings.id, data.trainingId))
        .limit(1);
      const targetUserIds =
        data.targetType === 'user'
          ? [data.targetUserId!]
          : (
              await deps.db
                .select({ userId: userGroups.userId })
                .from(userGroups)
                .where(eq(userGroups.groupId, data.targetGroupId!))
            ).map((r) => r.userId);

      await createNotifications(
        deps.db,
        targetUserIds.map((uid) => ({
          userId: uid,
          type: 'assignment',
          title: data.isMandatory ? 'Novo treinamento obrigatório' : 'Novo treinamento atribuído',
          message: tr?.title ?? 'Treinamento atribuído a você.',
          linkPath: `/training/${data.trainingId}`,
        })),
      );
      void dispatchWebhookEvent(deps.db, 'assignment.created', {
        assignmentId: created!.id,
        trainingId: data.trainingId,
        targetType: data.targetType,
        isMandatory: data.isMandatory,
      });

      return reply.code(201).send({ assignment: created });
    },
  );

  app.patch(
    '/api/v1/assignments/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = assignmentIdParamSchema.safeParse(request.params);
      const body = updateAssignmentSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid payload' });
      }

      const [updated] = await deps.db
        .update(trainingAssignments)
        .set({
          ...(body.data.isMandatory !== undefined ? { isMandatory: body.data.isMandatory } : {}),
          ...(body.data.dueDate !== undefined
            ? { dueDate: body.data.dueDate ? new Date(body.data.dueDate) : null }
            : {}),
          ...(body.data.notes !== undefined ? { notes: body.data.notes } : {}),
          updatedAt: new Date(),
        })
        .where(eq(trainingAssignments.id, params.data.id))
        .returning();

      if (!updated) {
        return reply.code(404).send({ errorCode: 'ASSIGNMENT_NOT_FOUND', message: 'Not found' });
      }

      return reply.code(200).send({ assignment: updated });
    },
  );

  app.post(
    '/api/v1/assignments/learning-path',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const schema = z
        .object({
          pathId: z.string().uuid(),
          targetType: z.enum(['user', 'group']),
          targetUserId: z.string().min(1).nullable().optional(),
          targetGroupId: z.string().uuid().nullable().optional(),
          isMandatory: z.boolean().optional().default(true),
          dueDate: z.string().datetime().nullable().optional(),
          notes: z.string().trim().max(500).optional().default(''),
        })
        .refine(
          (d) => (d.targetType === 'user' ? Boolean(d.targetUserId) : Boolean(d.targetGroupId)),
          { message: 'Target user or group is required' },
        );

      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const data = parsed.data;
      const [pathRow] = await deps.db
        .select({ id: learningPaths.id, title: learningPaths.title })
        .from(learningPaths)
        .where(eq(learningPaths.id, data.pathId))
        .limit(1);
      if (!pathRow) {
        return reply.code(404).send({ errorCode: 'NOT_FOUND', message: 'Learning path not found' });
      }

      const items = await deps.db
        .select({ trainingId: learningPathItems.trainingId })
        .from(learningPathItems)
        .where(eq(learningPathItems.pathId, pathRow.id));

      if (items.length === 0) {
        return reply.code(400).send({
          errorCode: 'EMPTY_LEARNING_PATH',
          message: 'Learning path has no trainings',
        });
      }

      let assignedCount = 0;
      let skippedCount = 0;
      for (const item of items) {
        const [dup] = await deps.db
          .select({ id: trainingAssignments.id })
          .from(trainingAssignments)
          .where(
            and(
              eq(trainingAssignments.trainingId, item.trainingId),
              eq(trainingAssignments.targetType, data.targetType),
              data.targetType === 'user'
                ? eq(trainingAssignments.targetUserId, data.targetUserId!)
                : eq(trainingAssignments.targetGroupId, data.targetGroupId!),
            ),
          )
          .limit(1);
        if (dup) {
          skippedCount += 1;
          continue;
        }
        await deps.db.insert(trainingAssignments).values({
          trainingId: item.trainingId,
          targetType: data.targetType,
          targetUserId: data.targetType === 'user' ? data.targetUserId! : null,
          targetGroupId: data.targetType === 'group' ? data.targetGroupId! : null,
          isMandatory: data.isMandatory,
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          assignedBy: request.currentUser!.id,
          notes: data.notes || `Trilha: ${pathRow.title}`,
        });
        assignedCount += 1;
      }

      const targetUserIds =
        data.targetType === 'user'
          ? [data.targetUserId!]
          : (
              await deps.db
                .select({ userId: userGroups.userId })
                .from(userGroups)
                .where(eq(userGroups.groupId, data.targetGroupId!))
            ).map((r) => r.userId);

      if (assignedCount > 0 && targetUserIds.length > 0) {
        await createNotifications(
          deps.db,
          targetUserIds.map((uid) => ({
            userId: uid,
            type: 'assignment',
            title: data.isMandatory ? 'Nova trilha obrigatória' : 'Nova trilha atribuída',
            message: `Você recebeu a trilha "${pathRow.title}" (${assignedCount} treinamento(s)).`,
            linkPath: '/paths',
          })),
        );
      }

      return reply.code(201).send({ assignedCount, skippedCount, pathTitle: pathRow.title });
    },
  );

  app.delete(
    '/api/v1/assignments/:id',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = assignmentIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid ID' });
      }

      const deleted = await deps.db
        .delete(trainingAssignments)
        .where(eq(trainingAssignments.id, params.data.id))
        .returning({ id: trainingAssignments.id });

      if (!deleted[0]) {
        return reply.code(404).send({ errorCode: 'ASSIGNMENT_NOT_FOUND', message: 'Not found' });
      }
      return reply.code(204).send();
    },
  );
}
