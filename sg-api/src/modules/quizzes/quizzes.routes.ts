import { and, asc, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import { canEditTraining, canViewTraining } from '../../auth/permissions.js';
import { getManageableTrainingIds, resolveEffectiveTrainingPermission } from '../../auth/training-access.js';
import type { Database } from '../../db/index.js';
import {
  QUIZ_ATTEMPT_STATUSES,
  QUIZ_QUESTION_TYPES,
  quizAttempts,
  quizOptions,
  quizQuestions,
  quizzes,
  trainingGroupPermissions,
  trainingPermissions,
  trainings,
  trainingSteps,
  user,
  userGroups,
} from '../../db/schema/index.js';
import { issueCertificateIfEligible } from '../certificates/certificates.service.js';
import { createNotifications } from '../notifications/notifications.service.js';

const trainingIdParamSchema = z.object({
  trainingId: z.string().uuid(),
});

const quizIdParamSchema = z.object({
  quizId: z.string().uuid(),
});

const attemptIdParamSchema = z.object({
  attemptId: z.string().uuid(),
});

const upsertQuizSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).optional().default(''),
  passingScore: z.number().int().min(1).max(100).default(70),
  maxAttempts: z.number().int().min(1).max(50).nullable().optional(),
  randomizeQuestions: z.boolean().optional().default(false),
  isRequired: z.boolean().optional().default(true),
  afterStepId: z.string().uuid().nullable().optional(),
  quizOrder: z.number().int().min(0).max(500).optional(),
  questions: z
    .array(
      z.object({
        questionType: z.enum(QUIZ_QUESTION_TYPES),
        prompt: z.string().trim().min(1).max(1000),
        points: z.number().int().min(1).max(100).default(1),
        options: z
          .array(
            z.object({
              label: z.string().trim().min(1).max(500),
              isCorrect: z.boolean().default(false),
            }),
          )
          .optional()
          .default([]),
      }),
    )
    .min(1)
    .max(100),
});

const submitAttemptSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().uuid(),
      selectedOptionId: z.string().uuid().nullable().optional(),
      textAnswer: z.string().trim().max(4000).nullable().optional(),
    }),
  ),
});

const reviewAttemptSchema = z.object({
  grades: z.array(
    z.object({
      questionId: z.string().uuid(),
      awardedPoints: z.number().int().min(0).max(100),
      feedback: z.string().trim().max(1000).optional().default(''),
    }),
  ),
});

const listAttemptsQuerySchema = z.object({
  status: z.enum(['all', ...QUIZ_ATTEMPT_STATUSES]).optional().default('all'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
  search: z.string().trim().max(120).optional(),
});

interface StoredAnswer {
  questionId: string;
  questionType: string;
  prompt: string;
  maxPoints: number;
  selectedOptionId?: string | null;
  textAnswer?: string | null;
  awardedPoints: number;
  isCorrect: boolean | null;
  feedback?: string;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export function registerQuizRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  async function checkCanEdit(trainingId: string, userId: string, role: string): Promise<boolean> {
    const [training] = await deps.db
      .select({ createdBy: trainings.createdBy })
      .from(trainings)
      .where(eq(trainings.id, trainingId))
      .limit(1);
    if (!training) return false;

    const [perm] = await deps.db
      .select({ permission: trainingPermissions.permission })
      .from(trainingPermissions)
      .where(
        and(
          eq(trainingPermissions.trainingId, trainingId),
          eq(trainingPermissions.userId, userId),
        ),
      )
      .limit(1);

    let effective = perm?.permission ?? null;
    if (!effective || effective === 'viewer') {
      const groupRows = await deps.db
        .select({ permission: trainingGroupPermissions.permission })
        .from(trainingGroupPermissions)
        .innerJoin(userGroups, eq(trainingGroupPermissions.groupId, userGroups.groupId))
        .where(
          and(
            eq(trainingGroupPermissions.trainingId, trainingId),
            eq(userGroups.userId, userId),
          ),
        );
      for (const row of groupRows) {
        if (row.permission === 'owner' || row.permission === 'editor') {
          effective = row.permission;
          break;
        }
      }
    }

    return canEditTraining(
      role as 'admin' | 'manager' | 'creator' | 'user',
      userId,
      training,
      effective,
    );
  }

  async function validateAfterStepId(
    trainingId: string,
    afterStepId: string | null | undefined,
  ): Promise<string | null> {
    if (!afterStepId) return null;
    const [step] = await deps.db
      .select({ id: trainingSteps.id })
      .from(trainingSteps)
      .where(and(eq(trainingSteps.id, afterStepId), eq(trainingSteps.trainingId, trainingId)))
      .limit(1);
    return step ? step.id : null;
  }

  async function hydrateQuizList(trainingId: string, actorId: string, isEditMode: boolean) {
    const quizRows = await deps.db
      .select()
      .from(quizzes)
      .where(eq(quizzes.trainingId, trainingId))
      .orderBy(asc(quizzes.quizOrder), asc(quizzes.createdAt));

    if (quizRows.length === 0) return [];

    const quizIds = quizRows.map((q) => q.id);
    const questions = await deps.db
      .select()
      .from(quizQuestions)
      .where(inArray(quizQuestions.quizId, quizIds))
      .orderBy(asc(quizQuestions.questionOrder));

    const questionIds = questions.map((q) => q.id);
    const [options, attempts] = await Promise.all([
      questionIds.length > 0
        ? deps.db
            .select()
            .from(quizOptions)
            .where(inArray(quizOptions.questionId, questionIds))
            .orderBy(asc(quizOptions.optionOrder))
        : Promise.resolve([]),
      deps.db
        .select()
        .from(quizAttempts)
        .where(and(inArray(quizAttempts.quizId, quizIds), eq(quizAttempts.userId, actorId)))
        .orderBy(desc(quizAttempts.attemptNumber)),
    ]);

    const optionsByQuestion = new Map<string, typeof options>();
    for (const opt of options) {
      const list = optionsByQuestion.get(opt.questionId) ?? [];
      list.push(opt);
      optionsByQuestion.set(opt.questionId, list);
    }

    const questionsByQuiz = new Map<string, typeof questions>();
    for (const q of questions) {
      const list = questionsByQuiz.get(q.quizId) ?? [];
      list.push(q);
      questionsByQuiz.set(q.quizId, list);
    }

    const attemptsByQuiz = new Map<string, typeof attempts>();
    for (const att of attempts) {
      const list = attemptsByQuiz.get(att.quizId) ?? [];
      list.push(att);
      attemptsByQuiz.set(att.quizId, list);
    }

    return quizRows.map((quiz) => {
      let formattedQuestions = (questionsByQuiz.get(quiz.id) ?? []).map((q) => ({
        id: q.id,
        questionType: q.questionType,
        prompt: q.prompt,
        points: q.points,
        questionOrder: q.questionOrder,
        options: (optionsByQuestion.get(q.id) ?? []).map((o) => ({
          id: o.id,
          label: o.label,
          optionOrder: o.optionOrder,
          ...(isEditMode ? { isCorrect: o.isCorrect } : {}),
        })),
      }));

      if (quiz.randomizeQuestions && !isEditMode) {
        formattedQuestions = shuffleArray(formattedQuestions);
      }

      const myAttempts = attemptsByQuiz.get(quiz.id) ?? [];
      const bestScore = myAttempts.reduce((max, a) => Math.max(max, a.percentage), 0);
      const passed = myAttempts.some((a) => a.passed);
      const attemptsRemaining =
        quiz.maxAttempts !== null ? Math.max(0, quiz.maxAttempts - myAttempts.length) : null;

      return {
        ...quiz,
        questions: formattedQuestions,
        myAttempts,
        bestScore,
        passed,
        attemptsRemaining,
      };
    });
  }

  async function saveQuizQuestionsTx(
    tx: Pick<Database, 'insert' | 'delete'>,
    quizId: string,
    questionsData: z.infer<typeof upsertQuizSchema>['questions'],
  ) {
    await tx.delete(quizQuestions).where(eq(quizQuestions.quizId, quizId));
    for (let qIdx = 0; qIdx < questionsData.length; qIdx += 1) {
      const q = questionsData[qIdx]!;
      const [insertedQ] = await tx
        .insert(quizQuestions)
        .values({
          quizId,
          questionType: q.questionType,
          prompt: q.prompt,
          points: q.points,
          questionOrder: qIdx,
        })
        .returning();

      if (q.questionType !== 'open_ended' && q.options.length > 0) {
        await tx.insert(quizOptions).values(
          q.options.map((o, oIdx) => ({
            questionId: insertedQ!.id,
            label: o.label,
            isCorrect: o.isCorrect,
            optionOrder: oIdx,
          })),
        );
      }
    }
  }

  async function evaluateAndInsertAttempt(
    quiz: typeof quizzes.$inferSelect,
    userId: string,
    answers: z.infer<typeof submitAttemptSchema>['answers'],
  ) {
    const { attempt, passed } = await deps.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${quiz.id}:${userId}`}))`);

      const pastAttempts = await tx
        .select({ id: quizAttempts.id })
        .from(quizAttempts)
        .where(and(eq(quizAttempts.quizId, quiz.id), eq(quizAttempts.userId, userId)));

      if (quiz.maxAttempts !== null && pastAttempts.length >= quiz.maxAttempts) {
        return { attempt: null, passed: false };
      }

      const questions = await tx
        .select()
        .from(quizQuestions)
        .where(eq(quizQuestions.quizId, quiz.id))
        .orderBy(asc(quizQuestions.questionOrder));

      const questionIds = questions.map((q) => q.id);
      const options =
        questionIds.length > 0
          ? await tx
              .select()
              .from(quizOptions)
              .where(inArray(quizOptions.questionId, questionIds))
          : [];

      const optionMap = new Map(options.map((o) => [o.id, o]));
      const answerMap = new Map(answers.map((a) => [a.questionId, a]));

      let score = 0;
      let maxScore = 0;
      let hasOpenEnded = false;
      const storedAnswers: StoredAnswer[] = [];

      for (const q of questions) {
        maxScore += q.points;
        const ans = answerMap.get(q.id);
        if (q.questionType === 'open_ended') {
          hasOpenEnded = true;
          storedAnswers.push({
            questionId: q.id,
            questionType: q.questionType,
            prompt: q.prompt,
            maxPoints: q.points,
            textAnswer: ans?.textAnswer ?? '',
            awardedPoints: 0,
            isCorrect: null,
          });
        } else {
          const selected = ans?.selectedOptionId ? optionMap.get(ans.selectedOptionId) : null;
          const correct = Boolean(selected && selected.questionId === q.id && selected.isCorrect);
          const awarded = correct ? q.points : 0;
          score += awarded;
          storedAnswers.push({
            questionId: q.id,
            questionType: q.questionType,
            prompt: q.prompt,
            maxPoints: q.points,
            selectedOptionId: ans?.selectedOptionId ?? null,
            awardedPoints: awarded,
            isCorrect: correct,
          });
        }
      }

      const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
      const status = hasOpenEnded ? 'pending_review' : 'graded';
      const isPassed = !hasOpenEnded && percentage >= quiz.passingScore;

      const [inserted] = await tx
        .insert(quizAttempts)
        .values({
          quizId: quiz.id,
          userId,
          attemptNumber: pastAttempts.length + 1,
          score,
          maxScore,
          percentage,
          passed: isPassed,
          status,
          answersJson: storedAnswers,
        })
        .returning();

      return { attempt: inserted ?? null, passed: isPassed };
    });

    if (!attempt) {
      return { error: 'MAX_ATTEMPTS_REACHED' as const };
    }

    let certificate = null;
    if (passed) {
      const certResult = await issueCertificateIfEligible(deps.db, userId, quiz.trainingId);
      if (certResult.ok) {
        certificate = certResult.certificate;
      }
    }

    return { attempt, certificate };
  }

  /** List all assessments for a training ordered by quizOrder. */
  app.get(
    '/api/v1/trainings/:trainingId/quizzes',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid training ID' });
      }
      const query = request.query as { mode?: string };
      const actor = request.currentUser!;
      const [tr] = await deps.db
        .select({ createdBy: trainings.createdBy, status: trainings.status, isPublic: trainings.isPublic })
        .from(trainings)
        .where(eq(trainings.id, params.data.trainingId))
        .limit(1);
      if (!tr) {
        return reply.code(404).send({ errorCode: 'TRAINING_NOT_FOUND', message: 'Training not found' });
      }
      const perm = await resolveEffectiveTrainingPermission(deps.db, params.data.trainingId, actor.id);
      if (!canViewTraining(actor.role, actor.id, tr, perm)) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      const canEdit = canEditTraining(actor.role, actor.id, tr, perm);
      const list = await hydrateQuizList(params.data.trainingId, actor.id, canEdit && query.mode === 'edit');
      return reply.code(200).send({ quizzes: list });
    },
  );

  /** Create a new assessment for a training (multi-quiz support). */
  app.post(
    '/api/v1/trainings/:trainingId/quizzes',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      const body = upsertQuizSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: body.success ? 'Invalid training ID' : body.error.issues.map((i) => i.message).join('; '),
        });
      }

      const actor = request.currentUser!;
      if (!(await checkCanEdit(params.data.trainingId, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Cannot edit this training' });
      }

      const data = body.data;
      const validAfterStepId = await validateAfterStepId(params.data.trainingId, data.afterStepId);
      const existingCountRows = await deps.db
        .select({ total: count() })
        .from(quizzes)
        .where(eq(quizzes.trainingId, params.data.trainingId));
      const defaultOrder = Number(existingCountRows[0]?.total ?? 0);

      const savedQuiz = await deps.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(quizzes)
          .values({
            trainingId: params.data.trainingId,
            title: data.title,
            description: data.description,
            passingScore: data.passingScore,
            maxAttempts: data.maxAttempts ?? null,
            randomizeQuestions: data.randomizeQuestions,
            isRequired: data.isRequired,
            afterStepId: validAfterStepId,
            quizOrder: data.quizOrder ?? defaultOrder,
          })
          .returning();

        await saveQuizQuestionsTx(tx, created!.id, data.questions);
        return created!;
      });

      const list = await hydrateQuizList(params.data.trainingId, actor.id, true);
      const hydrated = list.find((q) => q.id === savedQuiz.id) ?? savedQuiz;
      return reply.code(201).send({ quiz: hydrated });
    },
  );

  /** Update a specific assessment by quizId. */
  app.put(
    '/api/v1/quizzes/:quizId',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = quizIdParamSchema.safeParse(request.params);
      const body = upsertQuizSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: body.success ? 'Invalid quiz ID' : body.error.issues.map((i) => i.message).join('; '),
        });
      }

      const [existing] = await deps.db
        .select()
        .from(quizzes)
        .where(eq(quizzes.id, params.data.quizId))
        .limit(1);
      if (!existing) {
        return reply.code(404).send({ errorCode: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
      }

      const actor = request.currentUser!;
      if (!(await checkCanEdit(existing.trainingId, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Cannot edit this training' });
      }

      const data = body.data;
      const validAfterStepId =
        data.afterStepId === undefined
          ? existing.afterStepId
          : await validateAfterStepId(existing.trainingId, data.afterStepId);

      await deps.db.transaction(async (tx) => {
        await tx
          .update(quizzes)
          .set({
            title: data.title,
            description: data.description,
            passingScore: data.passingScore,
            maxAttempts: data.maxAttempts ?? null,
            randomizeQuestions: data.randomizeQuestions,
            isRequired: data.isRequired,
            afterStepId: validAfterStepId,
            quizOrder: data.quizOrder ?? existing.quizOrder,
            updatedAt: new Date(),
          })
          .where(eq(quizzes.id, existing.id));

        await saveQuizQuestionsTx(tx, existing.id, data.questions);
      });

      const list = await hydrateQuizList(existing.trainingId, actor.id, true);
      const hydrated = list.find((q) => q.id === existing.id) ?? existing;
      return reply.code(200).send({ quiz: hydrated });
    },
  );

  /** Delete a specific assessment by quizId. */
  app.delete(
    '/api/v1/quizzes/:quizId',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = quizIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid quiz ID' });
      }

      const [existing] = await deps.db
        .select({ id: quizzes.id, trainingId: quizzes.trainingId })
        .from(quizzes)
        .where(eq(quizzes.id, params.data.quizId))
        .limit(1);
      if (!existing) {
        return reply.code(404).send({ errorCode: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
      }

      const actor = request.currentUser!;
      if (!(await checkCanEdit(existing.trainingId, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Cannot edit this training' });
      }

      await deps.db.delete(quizzes).where(eq(quizzes.id, existing.id));
      return reply.code(204).send();
    },
  );

  /** Submit an attempt to a specific assessment by quizId. */
  app.post(
    '/api/v1/quizzes/:quizId/attempts',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = quizIdParamSchema.safeParse(request.params);
      const body = submitAttemptSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid attempt payload' });
      }

      const [quiz] = await deps.db
        .select()
        .from(quizzes)
        .where(eq(quizzes.id, params.data.quizId))
        .limit(1);
      if (!quiz) {
        return reply.code(404).send({ errorCode: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
      }
      const [tr] = await deps.db
        .select({ createdBy: trainings.createdBy, status: trainings.status, isPublic: trainings.isPublic })
        .from(trainings)
        .where(eq(trainings.id, quiz.trainingId))
        .limit(1);
      const actor = request.currentUser!;
      const perm = tr ? await resolveEffectiveTrainingPermission(deps.db, quiz.trainingId, actor.id) : null;
      if (!tr || !canViewTraining(actor.role, actor.id, tr, perm) || tr.status !== 'published') {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const result = await evaluateAndInsertAttempt(quiz, actor.id, body.data.answers);
      if ('error' in result) {
        return reply.code(400).send({
          errorCode: 'MAX_ATTEMPTS_REACHED',
          message: 'Maximum quiz attempts reached',
        });
      }
      return reply.code(201).send(result);
    },
  );

  /** Legacy single-quiz routes preserved for backwards compatibility. */
  app.get(
    '/api/v1/trainings/:trainingId/quiz',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid training ID' });
      }
      const query = request.query as { mode?: string };
      const actor = request.currentUser!;
      const [tr] = await deps.db
        .select({ createdBy: trainings.createdBy, status: trainings.status, isPublic: trainings.isPublic })
        .from(trainings)
        .where(eq(trainings.id, params.data.trainingId))
        .limit(1);
      if (!tr) {
        return reply.code(404).send({ errorCode: 'TRAINING_NOT_FOUND', message: 'Training not found' });
      }
      const perm = await resolveEffectiveTrainingPermission(deps.db, params.data.trainingId, actor.id);
      if (!canViewTraining(actor.role, actor.id, tr, perm)) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }
      const canEdit = canEditTraining(actor.role, actor.id, tr, perm);
      const list = await hydrateQuizList(params.data.trainingId, actor.id, canEdit && query.mode === 'edit');
      const primary = list[0];
      if (!primary) {
        return reply.code(200).send({ quiz: null });
      }
      const { myAttempts, bestScore, passed, attemptsRemaining, ...quizCore } = primary;
      return reply.code(200).send({
        quiz: quizCore,
        myAttempts,
        bestScore,
        passed,
        attemptsRemaining,
      });
    },
  );

  app.put(
    '/api/v1/trainings/:trainingId/quiz',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      const body = upsertQuizSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({
          errorCode: 'INVALID_REQUEST',
          message: body.success ? 'Invalid training ID' : body.error.issues.map((i) => i.message).join('; '),
        });
      }

      const actor = request.currentUser!;
      if (!(await checkCanEdit(params.data.trainingId, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Cannot edit this training' });
      }

      const data = body.data;
      const validAfterStepId = await validateAfterStepId(params.data.trainingId, data.afterStepId);
      const savedQuiz = await deps.db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: quizzes.id })
          .from(quizzes)
          .where(eq(quizzes.trainingId, params.data.trainingId))
          .orderBy(asc(quizzes.quizOrder), asc(quizzes.createdAt))
          .limit(1);

        let quizId: string;
        if (existing) {
          const [updated] = await tx
            .update(quizzes)
            .set({
              title: data.title,
              description: data.description,
              passingScore: data.passingScore,
              maxAttempts: data.maxAttempts ?? null,
              randomizeQuestions: data.randomizeQuestions,
              isRequired: data.isRequired,
              afterStepId: validAfterStepId,
              updatedAt: new Date(),
            })
            .where(eq(quizzes.id, existing.id))
            .returning();
          quizId = updated!.id;
        } else {
          const [created] = await tx
            .insert(quizzes)
            .values({
              trainingId: params.data.trainingId,
              title: data.title,
              description: data.description,
              passingScore: data.passingScore,
              maxAttempts: data.maxAttempts ?? null,
              randomizeQuestions: data.randomizeQuestions,
              isRequired: data.isRequired,
              afterStepId: validAfterStepId,
              quizOrder: data.quizOrder ?? 0,
            })
            .returning();
          quizId = created!.id;
        }

        await saveQuizQuestionsTx(tx, quizId, data.questions);
        const [full] = await tx.select().from(quizzes).where(eq(quizzes.id, quizId)).limit(1);
        return full!;
      });

      return reply.code(200).send({ quiz: savedQuiz });
    },
  );

  app.delete(
    '/api/v1/trainings/:trainingId/quiz',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid training ID' });
      }
      const actor = request.currentUser!;
      if (!(await checkCanEdit(params.data.trainingId, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Cannot edit this training' });
      }
      await deps.db.delete(quizzes).where(eq(quizzes.trainingId, params.data.trainingId));
      return reply.code(204).send();
    },
  );

  app.post(
    '/api/v1/trainings/:trainingId/quiz/attempts',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = trainingIdParamSchema.safeParse(request.params);
      const body = submitAttemptSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid attempt payload' });
      }

      const [quiz] = await deps.db
        .select()
        .from(quizzes)
        .where(eq(quizzes.trainingId, params.data.trainingId))
        .orderBy(asc(quizzes.quizOrder), asc(quizzes.createdAt))
        .limit(1);

      if (!quiz) {
        return reply.code(404).send({ errorCode: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
      }
      const [tr] = await deps.db
        .select({ createdBy: trainings.createdBy, status: trainings.status, isPublic: trainings.isPublic })
        .from(trainings)
        .where(eq(trainings.id, quiz.trainingId))
        .limit(1);
      const actor = request.currentUser!;
      const perm = tr ? await resolveEffectiveTrainingPermission(deps.db, quiz.trainingId, actor.id) : null;
      if (!tr || !canViewTraining(actor.role, actor.id, tr, perm) || tr.status !== 'published') {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const result = await evaluateAndInsertAttempt(quiz, actor.id, body.data.answers);
      if ('error' in result) {
        return reply.code(400).send({
          errorCode: 'MAX_ATTEMPTS_REACHED',
          message: 'Maximum quiz attempts reached',
        });
      }
      return reply.code(201).send(result);
    },
  );

  /** Shared helper to list quiz attempts with full correction audit history. */
  async function queryQuizAttempts(filters: {
    status: 'all' | 'graded' | 'pending_review';
    page: number;
    pageSize: number;
    search?: string;
    trainingId?: string;
    allowedTrainingIds?: string[] | null;
  }) {
    if (filters.allowedTrainingIds && filters.allowedTrainingIds.length === 0) {
      return {
        attempts: [],
        pagination: { page: filters.page, pageSize: filters.pageSize, total: 0, totalPages: 0 },
      };
    }
    const reviewer = alias(user, 'reviewer');
    const conditions = [];

    if (filters.allowedTrainingIds) {
      conditions.push(inArray(quizzes.trainingId, filters.allowedTrainingIds));
    }
    if (filters.trainingId && z.string().uuid().safeParse(filters.trainingId).success) {
      conditions.push(eq(quizzes.trainingId, filters.trainingId));
    }
    if (filters.status !== 'all') {
      conditions.push(eq(quizAttempts.status, filters.status));
    }
    if (filters.search) {
      const pat = `%${filters.search}%`;
      conditions.push(
        or(ilike(user.name, pat), ilike(user.email, pat), ilike(trainings.title, pat), ilike(quizzes.title, pat)),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const totalRows = await deps.db
      .select({ total: count() })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .innerJoin(trainings, eq(quizzes.trainingId, trainings.id))
      .innerJoin(user, eq(quizAttempts.userId, user.id))
      .where(whereClause);
    const total = Number(totalRows[0]?.total ?? 0);

    const rows = await deps.db
      .select({
        id: quizAttempts.id,
        quizId: quizAttempts.quizId,
        quizTitle: quizzes.title,
        trainingId: quizzes.trainingId,
        trainingTitle: trainings.title,
        passingScore: quizzes.passingScore,
        userId: quizAttempts.userId,
        userName: user.name,
        userEmail: user.email,
        attemptNumber: quizAttempts.attemptNumber,
        score: quizAttempts.score,
        maxScore: quizAttempts.maxScore,
        percentage: quizAttempts.percentage,
        passed: quizAttempts.passed,
        status: quizAttempts.status,
        answersJson: quizAttempts.answersJson,
        submittedAt: quizAttempts.submittedAt,
        reviewedBy: quizAttempts.reviewedBy,
        reviewerName: reviewer.name,
        reviewedAt: quizAttempts.reviewedAt,
      })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .innerJoin(trainings, eq(quizzes.trainingId, trainings.id))
      .innerJoin(user, eq(quizAttempts.userId, user.id))
      .leftJoin(reviewer, eq(quizAttempts.reviewedBy, reviewer.id))
      .where(whereClause)
      .orderBy(desc(quizAttempts.submittedAt))
      .limit(filters.pageSize)
      .offset((filters.page - 1) * filters.pageSize);

    return {
      attempts: rows,
      pagination: {
        page: filters.page,
        pageSize: filters.pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / filters.pageSize),
      },
    };
  }

  /** List all attempts (pending_review, graded, or all) with full correction history. */
  app.get(
    '/api/v1/quiz-attempts',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = listAttemptsQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_QUERY', message: 'Invalid query params' });
      }
      const actor = request.currentUser!;
      const allowedTrainingIds =
        actor.role === 'creator' ? await getManageableTrainingIds(deps.db, actor.id) : null;
      const rawQuery = request.query as { trainingId?: string };
      const result = await queryQuizAttempts({
        ...parsed.data,
        trainingId: rawQuery.trainingId,
        allowedTrainingIds,
      });
      return reply.code(200).send(result);
    },
  );

  /** Legacy endpoint returning pending_review attempts. */
  app.get(
    '/api/v1/quiz-attempts/pending',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const actor = request.currentUser!;
      const allowedTrainingIds =
        actor.role === 'creator' ? await getManageableTrainingIds(deps.db, actor.id) : null;
      const result = await queryQuizAttempts({
        status: 'pending_review',
        page: 1,
        pageSize: 100,
        allowedTrainingIds,
      });
      return reply.code(200).send({ attempts: result.attempts });
    },
  );

  app.patch(
    '/api/v1/quiz-attempts/:attemptId/review',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager', 'creator'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = attemptIdParamSchema.safeParse(request.params);
      const body = reviewAttemptSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Invalid review payload' });
      }

      const [attempt] = await deps.db
        .select()
        .from(quizAttempts)
        .where(eq(quizAttempts.id, params.data.attemptId))
        .limit(1);

      if (!attempt) {
        return reply.code(404).send({ errorCode: 'ATTEMPT_NOT_FOUND', message: 'Attempt not found' });
      }

      const [quiz] = await deps.db
        .select()
        .from(quizzes)
        .where(eq(quizzes.id, attempt.quizId))
        .limit(1);

      if (!quiz) {
        return reply.code(404).send({ errorCode: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
      }
      const actor = request.currentUser!;
      if (actor.role === 'creator' && !(await checkCanEdit(quiz.trainingId, actor.id, actor.role))) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Forbidden' });
      }

      const gradeMap = new Map(body.data.grades.map((g) => [g.questionId, g]));
      const answers = (Array.isArray(attempt.answersJson) ? attempt.answersJson : []) as StoredAnswer[];

      let totalScore = 0;
      let maxScore = 0;
      const updatedAnswers = answers.map((ans) => {
        maxScore += ans.maxPoints;
        const g = gradeMap.get(ans.questionId);
        if (g) {
          const clamped = Math.min(Math.max(0, g.awardedPoints), ans.maxPoints);
          totalScore += clamped;
          return {
            ...ans,
            awardedPoints: clamped,
            isCorrect: clamped >= ans.maxPoints,
            feedback: g.feedback ?? '',
          };
        }
        totalScore += ans.awardedPoints;
        return ans;
      });

      const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
      const passed = percentage >= quiz.passingScore;

      const [updated] = await deps.db
        .update(quizAttempts)
        .set({
          score: totalScore,
          maxScore,
          percentage,
          passed,
          status: 'graded',
          answersJson: updatedAnswers,
          reviewedBy: request.currentUser!.id,
          reviewedAt: new Date(),
        })
        .where(eq(quizAttempts.id, attempt.id))
        .returning();

      await createNotifications(deps.db, [
        {
          userId: attempt.userId,
          type: 'quiz',
          title: 'Avaliação corrigida',
          message: `Sua tentativa em "${quiz.title}" foi corrigida (${percentage}%).`,
          linkPath: `/training/${quiz.trainingId}?mode=study`,
        },
      ]);

      let certificate = null;
      if (passed) {
        const certResult = await issueCertificateIfEligible(deps.db, attempt.userId, quiz.trainingId);
        if (certResult.ok) certificate = certResult.certificate;
      }

      return reply.code(200).send({
        attempt: {
          ...updated,
          reviewerName: request.currentUser!.name,
        },
        certificate,
      });
    },
  );
}
