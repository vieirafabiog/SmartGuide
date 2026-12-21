import { and, count, desc, eq, ilike, inArray, isNull, or } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthInstance } from '../../auth/auth.js';
import { createAuthGuards } from '../../auth/guards.js';
import type { Database } from '../../db/index.js';
import {
  certificates,
  groups,
  quizAttempts,
  quizzes,
  stepQuestions,
  trainingAcknowledgements,
  trainingAssignments,
  trainingGroupPermissions,
  trainingPermissions,
  trainingProgress,
  trainingReviews,
  trainings,
  trainingSteps,
  user,
  userGroups,
} from '../../db/schema/index.js';

const userIdParamSchema = z.object({ userId: z.string().min(1) });
const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(120),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});
const overviewQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(365).optional().default(30),
  groupId: z.string().uuid().optional(),
});

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function registerAnalyticsAndSearchRoutes(
  app: FastifyInstance,
  deps: { db: Database; auth: AuthInstance },
): void {
  const guards = createAuthGuards(deps.auth);

  /** Comprehensive Executive LMS Analytics Dashboard (Admin & Manager). */
  app.get(
    '/api/v1/analytics/overview',
    { preHandler: [guards.requireAuth, guards.requireRole(['admin', 'manager'])] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = overviewQuerySchema.safeParse(request.query);
      const days = parsed.success ? parsed.data.days : 30;
      const filterGroupId = parsed.success ? parsed.data.groupId : undefined;

      const [
        allUsers,
        allTrainings,
        allSteps,
        allGroups,
        allGroupMembers,
        allAssignments,
        allCerts,
        allAttempts,
        allQuizzes,
        allProgress,
        allReviews,
        allQuestions,
      ] = await Promise.all([
        deps.db
          .select({ id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive })
          .from(user),
        deps.db
          .select({ id: trainings.id, title: trainings.title, status: trainings.status, level: trainings.level })
          .from(trainings),
        deps.db.select({ id: trainingSteps.id, trainingId: trainingSteps.trainingId }).from(trainingSteps),
        deps.db.select().from(groups),
        deps.db.select().from(userGroups),
        deps.db.select().from(trainingAssignments),
        deps.db.select().from(certificates),
        deps.db.select().from(quizAttempts),
        deps.db.select({ id: quizzes.id, trainingId: quizzes.trainingId }).from(quizzes),
        deps.db
          .select({
            userId: trainingProgress.userId,
            trainingId: trainingProgress.trainingId,
            stepId: trainingProgress.stepId,
            completed: trainingProgress.completed,
            completedAt: trainingProgress.completedAt,
          })
          .from(trainingProgress)
          .where(eq(trainingProgress.completed, true)),
        deps.db
          .select({ trainingId: trainingReviews.trainingId, rating: trainingReviews.rating })
          .from(trainingReviews),
        deps.db
          .select({ id: stepQuestions.id, status: stepQuestions.status, userId: stepQuestions.userId })
          .from(stepQuestions),
      ]);

      // Optional group scoping for users
      const membersByGroup = new Map<string, string[]>();
      for (const m of allGroupMembers) {
        const list = membersByGroup.get(m.groupId) ?? [];
        list.push(m.userId);
        membersByGroup.set(m.groupId, list);
      }
      const scopedUserIds = filterGroupId
        ? new Set(membersByGroup.get(filterGroupId) ?? [])
        : null;

      const filteredUsers = scopedUserIds
        ? allUsers.filter((u) => scopedUserIds.has(u.id))
        : allUsers;
      const filteredCerts = scopedUserIds
        ? allCerts.filter((c) => scopedUserIds.has(c.userId))
        : allCerts;
      const filteredAttempts = scopedUserIds
        ? allAttempts.filter((a) => scopedUserIds.has(a.userId))
        : allAttempts;
      const filteredProgress = scopedUserIds
        ? allProgress.filter((p) => scopedUserIds.has(p.userId))
        : allProgress;

      const publishedTrainings = allTrainings.filter((t) => t.status === 'published');
      const draftTrainings = allTrainings.filter((t) => t.status === 'draft');

      // Maps
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const groupMap = new Map(allGroups.map((g) => [g.id, g]));
      const trainingMap = new Map(allTrainings.map((t) => [t.id, t]));
      const quizTrainingMap = new Map(allQuizzes.map((q) => [q.id, q.trainingId]));

      const stepCountByTraining = new Map<string, number>();
      for (const s of allSteps) {
        stepCountByTraining.set(s.trainingId, (stepCountByTraining.get(s.trainingId) ?? 0) + 1);
      }

      // Completion lookup per (userId:trainingId)
      const userStepsByTraining = new Map<string, number>();
      for (const p of filteredProgress) {
        const key = `${p.userId}:${p.trainingId}`;
        userStepsByTraining.set(key, (userStepsByTraining.get(key) ?? 0) + 1);
      }

      const certSet = new Set(allCerts.map((c) => `${c.userId}:${c.trainingId}`));
      const isUserCompletedTraining = (uid: string, tid: string) => {
        if (certSet.has(`${uid}:${tid}`)) return true;
        const total = stepCountByTraining.get(tid) ?? 0;
        if (total === 0) return false;
        return (userStepsByTraining.get(`${uid}:${tid}`) ?? 0) >= total;
      };

      // Quiz metrics
      const gradedAttempts = filteredAttempts.filter((a) => a.status === 'graded');
      const pendingQuizReviews = filteredAttempts.filter((a) => a.status === 'pending_review').length;
      const avgQuizScore =
        gradedAttempts.length > 0
          ? Math.round(
              gradedAttempts.reduce((acc, a) => acc + a.percentage, 0) / gradedAttempts.length,
            )
          : 0;
      const quizPassRate =
        gradedAttempts.length > 0
          ? Math.round(
              (gradedAttempts.filter((a) => a.passed).length / gradedAttempts.length) * 100,
            )
          : 0;

      // Unanswered Q&A questions (formal step_questions), scoped by group if filtered
      const unansweredQuestions = allQuestions.filter(
        (q) => q.status === 'pending' && (!scopedUserIds || scopedUserIds.has(q.userId)),
      ).length;

      // Department compliance & overdue items
      const now = Date.now();
      const overdueItems: Array<{
        assignmentId: string;
        trainingId: string;
        trainingTitle: string;
        targetName: string;
        targetType: 'user' | 'group';
        dueDate: string;
        daysOverdue: number;
        pendingCount: number;
      }> = [];

      let totalExpectedOverall = 0;
      let totalCompletedOverall = 0;

      for (const a of allAssignments) {
        if (filterGroupId && a.targetType === 'group' && a.targetGroupId !== filterGroupId) continue;
        if (filterGroupId && a.targetType === 'user' && (!a.targetUserId || !scopedUserIds?.has(a.targetUserId))) continue;

        const targetUsers =
          a.targetType === 'user'
            ? a.targetUserId
              ? [a.targetUserId]
              : []
            : (membersByGroup.get(a.targetGroupId ?? '') ?? []);

        let pendingCount = 0;
        for (const uid of targetUsers) {
          totalExpectedOverall += 1;
          if (isUserCompletedTraining(uid, a.trainingId)) {
            totalCompletedOverall += 1;
          } else {
            pendingCount += 1;
          }
        }

        if (a.dueDate && a.dueDate.getTime() < now && pendingCount > 0) {
          const daysOverdue = Math.max(1, Math.ceil((now - a.dueDate.getTime()) / 86_400_000));
          const targetName =
            a.targetType === 'user'
              ? (userMap.get(a.targetUserId ?? '')?.name ?? 'Colaborador')
              : (groupMap.get(a.targetGroupId ?? '')?.name ?? 'Departamento');
          overdueItems.push({
            assignmentId: a.id,
            trainingId: a.trainingId,
            trainingTitle: trainingMap.get(a.trainingId)?.title ?? 'Treinamento',
            targetName,
            targetType: a.targetType,
            dueDate: a.dueDate.toISOString(),
            daysOverdue,
            pendingCount,
          });
        }
      }
      overdueItems.sort((a, b) => b.daysOverdue - a.daysOverdue);

      const complianceByGroup = allGroups
        .filter((g) => !filterGroupId || g.id === filterGroupId)
        .map((g) => {
          const members = membersByGroup.get(g.id) ?? [];
          const groupAssigns = allAssignments.filter(
            (a) => a.targetType === 'group' && a.targetGroupId === g.id,
          );
          const assignedTrainings = Array.from(new Set(groupAssigns.map((a) => a.trainingId)));
          const totalExpected = members.length * assignedTrainings.length;
          let completed = 0;
          let overdueCount = 0;
          for (const uid of members) {
            for (const tid of assignedTrainings) {
              if (isUserCompletedTraining(uid, tid)) {
                completed += 1;
              } else {
                const hasOverdue = groupAssigns.some(
                  (a) => a.trainingId === tid && a.dueDate && a.dueDate.getTime() < now,
                );
                if (hasOverdue) overdueCount += 1;
              }
            }
          }
          const complianceRate =
            totalExpected > 0 ? Math.round((completed / totalExpected) * 100) : 100;
          return {
            groupId: g.id,
            groupName: g.name,
            memberCount: members.length,
            assignedTrainingsCount: assignedTrainings.length,
            completedCount: completed,
            expectedCount: totalExpected,
            overdueCount,
            complianceRate,
          };
        })
        .sort((a, b) => a.complianceRate - b.complianceRate);

      // Daily Activity Time-Series (last N days)
      const buckets = new Map<
        string,
        { date: string; stepsCompleted: number; certificatesIssued: number; quizAttempts: number }
      >();
      const startMs = Date.now() - (days - 1) * 86_400_000;
      for (let i = 0; i < days; i += 1) {
        const key = toDateKey(new Date(startMs + i * 86_400_000));
        buckets.set(key, { date: key, stepsCompleted: 0, certificatesIssued: 0, quizAttempts: 0 });
      }
      for (const p of filteredProgress) {
        if (!p.completedAt) continue;
        const b = buckets.get(toDateKey(p.completedAt));
        if (b) b.stepsCompleted += 1;
      }
      for (const c of filteredCerts) {
        const b = buckets.get(toDateKey(c.issuedAt));
        if (b) b.certificatesIssued += 1;
      }
      for (const a of filteredAttempts) {
        const b = buckets.get(toDateKey(a.submittedAt));
        if (b) b.quizAttempts += 1;
      }
      const activitySeries = Array.from(buckets.values());

      // Per-Training Performance
      const ratingsByTraining = new Map<string, { sum: number; count: number }>();
      for (const r of allReviews) {
        const cur = ratingsByTraining.get(r.trainingId) ?? { sum: 0, count: 0 };
        cur.sum += r.rating;
        cur.count += 1;
        ratingsByTraining.set(r.trainingId, cur);
      }

      const trainingPerformance = publishedTrainings.map((tr) => {
        const stepCount = stepCountByTraining.get(tr.id) ?? 0;
        const learnersMap = new Map<string, number>();
        for (const p of filteredProgress) {
          if (p.trainingId === tr.id) {
            learnersMap.set(p.userId, (learnersMap.get(p.userId) ?? 0) + 1);
          }
        }
        const trCerts = filteredCerts.filter((c) => c.trainingId === tr.id);
        for (const c of trCerts) {
          if (!learnersMap.has(c.userId)) learnersMap.set(c.userId, stepCount);
        }
        const learnersStarted = learnersMap.size;
        let learnersCompleted = 0;
        for (const [uid, doneSteps] of learnersMap.entries()) {
          if (certSet.has(`${uid}:${tr.id}`) || (stepCount > 0 && doneSteps >= stepCount)) {
            learnersCompleted += 1;
          }
        }
        const completionRate =
          learnersStarted > 0 ? Math.round((learnersCompleted / learnersStarted) * 100) : 0;

        const trAttempts = gradedAttempts.filter((a) => quizTrainingMap.get(a.quizId) === tr.id);
        const trAvgQuiz =
          trAttempts.length > 0
            ? Math.round(trAttempts.reduce((acc, a) => acc + a.percentage, 0) / trAttempts.length)
            : null;
        const rStat = ratingsByTraining.get(tr.id);

        return {
          trainingId: tr.id,
          title: tr.title,
          level: tr.level,
          stepCount,
          learnersStarted,
          learnersCompleted,
          completionRate,
          avgQuizScore: trAvgQuiz,
          ratingAverage: rStat ? Math.round((rStat.sum / rStat.count) * 10) / 10 : 0,
          ratingCount: rStat?.count ?? 0,
          certificatesCount: trCerts.length,
        };
      });
      trainingPerformance.sort((a, b) => b.learnersStarted - a.learnersStarted);

      // Top Learners Engagement Ranking
      const topLearners = filteredUsers
        .map((u) => {
          const doneSteps = filteredProgress.filter((p) => p.userId === u.id).length;
          const uCerts = filteredCerts.filter((c) => c.userId === u.id).length;
          const uAtts = gradedAttempts.filter((a) => a.userId === u.id);
          const avgScore =
            uAtts.length > 0
              ? Math.round(uAtts.reduce((acc, a) => acc + a.percentage, 0) / uAtts.length)
              : null;
          return {
            userId: u.id,
            name: u.name,
            email: u.email,
            completedSteps: doneSteps,
            certificatesCount: uCerts,
            avgScore,
          };
        })
        .sort((a, b) => b.certificatesCount - a.certificatesCount || b.completedSteps - a.completedSteps)
        .slice(0, 15);

      const overallComplianceRate =
        totalExpectedOverall > 0
          ? Math.round((totalCompletedOverall / totalExpectedOverall) * 100)
          : 100;

      return reply.code(200).send({
        overview: {
          totalUsers: filteredUsers.length,
          activeUsers: filteredUsers.filter((u) => u.isActive).length,
          publishedTrainings: publishedTrainings.length,
          draftTrainings: draftTrainings.length,
          certificatesIssued: filteredCerts.length,
          pendingQuizReviews,
          avgQuizScore,
          quizPassRate,
          overdueAssignments: overdueItems.length,
          totalCompletedSteps: filteredProgress.length,
          overallComplianceRate,
          unansweredQuestions,
        },
        activitySeries,
        complianceByGroup,
        trainingPerformance,
        overdueItems: overdueItems.slice(0, 20),
        topLearners,
      });
    },
  );

  /** Complete employee training dossier (Admin, Manager, or self). */
  app.get(
    '/api/v1/analytics/users/:userId/dossier',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = userIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ errorCode: 'INVALID_ID', message: 'Invalid user ID' });
      }
      const actor = request.currentUser!;
      if (
        actor.id !== params.data.userId &&
        actor.role !== 'admin' &&
        actor.role !== 'manager'
      ) {
        return reply.code(403).send({ errorCode: 'FORBIDDEN', message: 'Insufficient permissions' });
      }

      const [employee] = await deps.db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          isActive: user.isActive,
          createdAt: user.createdAt,
        })
        .from(user)
        .where(eq(user.id, params.data.userId))
        .limit(1);

      if (!employee) {
        return reply.code(404).send({ errorCode: 'USER_NOT_FOUND', message: 'User not found' });
      }

      const [userGroupRows, certRows, attemptRows, ackRows, progressRows] = await Promise.all([
        deps.db
          .select({ id: groups.id, name: groups.name })
          .from(userGroups)
          .innerJoin(groups, eq(userGroups.groupId, groups.id))
          .where(eq(userGroups.userId, employee.id)),
        deps.db
          .select()
          .from(certificates)
          .where(eq(certificates.userId, employee.id))
          .orderBy(desc(certificates.issuedAt)),
        deps.db
          .select({
            id: quizAttempts.id,
            quizTitle: quizzes.title,
            trainingTitle: trainings.title,
            percentage: quizAttempts.percentage,
            passed: quizAttempts.passed,
            status: quizAttempts.status,
            submittedAt: quizAttempts.submittedAt,
          })
          .from(quizAttempts)
          .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
          .innerJoin(trainings, eq(quizzes.trainingId, trainings.id))
          .where(eq(quizAttempts.userId, employee.id))
          .orderBy(desc(quizAttempts.submittedAt)),
        deps.db
          .select({
            id: trainingAcknowledgements.id,
            trainingId: trainingAcknowledgements.trainingId,
            trainingTitle: trainings.title,
            versionNumber: trainingAcknowledgements.versionNumber,
            acknowledgedAt: trainingAcknowledgements.acknowledgedAt,
          })
          .from(trainingAcknowledgements)
          .innerJoin(trainings, eq(trainingAcknowledgements.trainingId, trainings.id))
          .where(eq(trainingAcknowledgements.userId, employee.id))
          .orderBy(desc(trainingAcknowledgements.acknowledgedAt)),
        deps.db
          .select({
            trainingId: trainingProgress.trainingId,
            completed: trainingProgress.completed,
          })
          .from(trainingProgress)
          .where(and(eq(trainingProgress.userId, employee.id), eq(trainingProgress.completed, true))),
      ]);

      return reply.code(200).send({
        employee,
        groups: userGroupRows,
        certificates: certRows,
        quizAttempts: attemptRows,
        acknowledgements: ackRows,
        completedStepsCount: progressRows.length,
      });
    },
  );

  /** Full-text search across trainings AND step titles/contents. */
  app.get(
    '/api/v1/search',
    { preHandler: [guards.requireAuth] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = searchQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({ errorCode: 'INVALID_REQUEST', message: 'Query too short' });
      }
      const pattern = `%${parsed.data.q}%`;
      const actor = request.currentUser!;

      let visibilityCond;
      if (actor.role !== 'admin') {
        const [directPerms, userGroupRows] = await Promise.all([
          deps.db
            .select({ trainingId: trainingPermissions.trainingId })
            .from(trainingPermissions)
            .where(eq(trainingPermissions.userId, actor.id)),
          deps.db
            .select({ groupId: userGroups.groupId })
            .from(userGroups)
            .where(eq(userGroups.userId, actor.id)),
        ]);
        const groupIds = userGroupRows.map((g) => g.groupId);
        const [groupPerms, directAssigns, groupAssigns] = await Promise.all([
          groupIds.length > 0
            ? deps.db
                .select({ trainingId: trainingGroupPermissions.trainingId })
                .from(trainingGroupPermissions)
                .where(inArray(trainingGroupPermissions.groupId, groupIds))
            : Promise.resolve([]),
          deps.db
            .select({ trainingId: trainingAssignments.trainingId })
            .from(trainingAssignments)
            .where(and(eq(trainingAssignments.targetType, 'user'), eq(trainingAssignments.targetUserId, actor.id))),
          groupIds.length > 0
            ? deps.db
                .select({ trainingId: trainingAssignments.trainingId })
                .from(trainingAssignments)
                .where(and(eq(trainingAssignments.targetType, 'group'), inArray(trainingAssignments.targetGroupId, groupIds)))
            : Promise.resolve([]),
        ]);
        const sharedIds = Array.from(
          new Set([
            ...directPerms.map((r) => r.trainingId),
            ...groupPerms.map((r) => r.trainingId),
            ...directAssigns.map((r) => r.trainingId),
            ...groupAssigns.map((r) => r.trainingId),
          ]),
        );

        const publicPublished = and(eq(trainings.status, 'published'), eq(trainings.isPublic, true));
        const ownCreated = eq(trainings.createdBy, actor.id);
        visibilityCond =
          sharedIds.length > 0
            ? or(publicPublished, ownCreated, and(inArray(trainings.id, sharedIds), eq(trainings.status, 'published')))
            : or(publicPublished, ownCreated);
      }

      const trainingSearchCond = or(ilike(trainings.title, pattern), ilike(trainings.description, pattern));
      const matchedTrainings = await deps.db
        .select({
          id: trainings.id,
          title: trainings.title,
          status: trainings.status,
        })
        .from(trainings)
        .where(visibilityCond ? and(trainingSearchCond, visibilityCond) : trainingSearchCond)
        .limit(parsed.data.limit);

      const stepSearchCond = or(ilike(trainingSteps.title, pattern), ilike(trainingSteps.content, pattern));
      const matchedSteps = await deps.db
        .select({
          stepId: trainingSteps.id,
          stepTitle: trainingSteps.title,
          stepOrder: trainingSteps.stepOrder,
          trainingId: trainings.id,
          trainingTitle: trainings.title,
        })
        .from(trainingSteps)
        .innerJoin(trainings, eq(trainingSteps.trainingId, trainings.id))
        .where(visibilityCond ? and(stepSearchCond, visibilityCond) : stepSearchCond)
        .limit(parsed.data.limit);

      return reply.code(200).send({
        trainings: matchedTrainings,
        steps: matchedSteps,
      });
    },
  );
}

export { inArray, isNull };
